// Zero-dependency MQTT 3.1.1 over WebSocket real-time room sync (Mainland China friendly via EMQX)
(function () {
  const BROKERS = [
    "wss://broker.emqx.io:8084/mqtt",
    "wss://broker-cn.emqx.io:8084/mqtt"
  ];
  const TOPIC_PREFIX = "df_tactical_sync_v1/room/";

  function encodeRemainingLength(len) {
    const out = [];
    do {
      let byte = len % 128;
      len = Math.floor(len / 128);
      if (len > 0) byte |= 128;
      out.push(byte);
    } while (len > 0);
    return out;
  }

  function encodeUTF8(str) {
    const bytes = new TextEncoder().encode(str);
    const out = new Uint8Array(2 + bytes.length);
    out[0] = (bytes.length >> 8) & 0xff;
    out[1] = bytes.length & 0xff;
    out.set(bytes, 2);
    return out;
  }

  function buildPacket(headerByte, payloadParts) {
    let total = 0;
    for (const p of payloadParts) total += p.length;
    const remLen = encodeRemainingLength(total);
    const packet = new Uint8Array(1 + remLen.length + total);
    packet[0] = headerByte;
    packet.set(remLen, 1);
    let offset = 1 + remLen.length;
    for (const p of payloadParts) {
      packet.set(p, offset);
      offset += p.length;
    }
    return packet;
  }

  function buildConnectPacket(clientId) {
    const protoName = encodeUTF8("MQTT");
    const protoLevel = new Uint8Array([4]); // MQTT 3.1.1
    const connectFlags = new Uint8Array([2]); // Clean session
    const keepAlive = new Uint8Array([0, 30]); // 30s
    const cid = encodeUTF8(clientId);
    return buildPacket(0x10, [protoName, protoLevel, connectFlags, keepAlive, cid]);
  }

  function buildSubscribePacket(packetId, topic) {
    const pid = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
    const t = encodeUTF8(topic);
    const qos = new Uint8Array([0]);
    return buildPacket(0x82, [pid, t, qos]);
  }

  function buildPublishPacket(topic, payloadStr) {
    const t = encodeUTF8(topic);
    const payload = new TextEncoder().encode(payloadStr);
    return buildPacket(0x30, [t, payload]);
  }

  function buildPingPacket() {
    return new Uint8Array([0xc0, 0x00]);
  }

  function parsePackets(buf, onPublish) {
    let i = 0;
    while (i < buf.length) {
      const type = buf[i] >> 4;
      let multiplier = 1;
      let remLen = 0;
      let pos = i + 1;
      let byte = 0;
      do {
        if (pos >= buf.length) return;
        byte = buf[pos++];
        remLen += (byte & 127) * multiplier;
        multiplier *= 128;
      } while ((byte & 128) !== 0);

      const end = pos + remLen;
      if (end > buf.length) return;

      if (type === 3) {
        // PUBLISH
        const qos = (buf[i] >> 1) & 0x03;
        const topicLen = (buf[pos] << 8) | buf[pos + 1];
        const topicStart = pos + 2;
        const topicEnd = topicStart + topicLen;
        let payloadStart = topicEnd;
        if (qos > 0) payloadStart += 2;
        const payloadBytes = buf.slice(payloadStart, end);
        const text = new TextDecoder().decode(payloadBytes);
        onPublish(text);
      }
      i = end;
    }
  }

  class SquadSync {
    constructor() {
      this.clientId = "df_" + Math.random().toString(36).slice(2, 10) + "_" + Date.now().toString(36);
      this.roomId = this.resolveInitialRoom();
      this.ws = null;
      this.brokerIdx = 0;
      this.connected = false;
      this.pingTimer = null;
      this.heartbeatTimer = null;
      this.reconnectTimer = null;
      this.peers = new Map(); // peerId -> lastSeenTs
      this.onMessage = null;
      this.onStatusChange = null;
      this.packetSeq = 1;
    }

    resolveInitialRoom() {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = (params.get("room") || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 16);
      if (fromUrl) {
        try { localStorage.setItem("df_last_room", fromUrl); } catch {}
        return fromUrl;
      }
      // Default shared squad room so friends opening the exact same link sync immediately!
      return "SQUAD-01";
    }

    getTopic() {
      return TOPIC_PREFIX + this.roomId;
    }

    getShareUrl() {
      const url = new URL(window.location.href);
      url.searchParams.set("room", this.roomId);
      return url.toString();
    }

    getOnlineCount() {
      const now = Date.now();
      for (const [id, ts] of this.peers.entries()) {
        if (now - ts > 16000) this.peers.delete(id);
      }
      return this.peers.size + (this.connected ? 1 : 0);
    }

    emitStatus(status) {
      if (typeof this.onStatusChange === "function") {
        this.onStatusChange({
          status,
          roomId: this.roomId,
          onlineCount: this.getOnlineCount()
        });
      }
    }

    connect() {
      this.disconnect(false);
      this.emitStatus("connecting");
      const url = BROKERS[this.brokerIdx % BROKERS.length];

      try {
        const ws = new WebSocket(url, ["mqtt"]);
        ws.binaryType = "arraybuffer";
        this.ws = ws;

        const connectTimeout = setTimeout(() => {
          if (ws.readyState !== WebSocket.OPEN) {
            ws.close();
          }
        }, 6500);

        ws.onopen = () => {
          clearTimeout(connectTimeout);
          ws.send(buildConnectPacket(this.clientId));
          setTimeout(() => {
            if (this.ws !== ws || ws.readyState !== WebSocket.OPEN) return;
            ws.send(buildSubscribePacket(this.packetSeq++, this.getTopic()));
            this.connected = true;
            this.emitStatus("connected");
            this.send({ type: "HELLO" });
            this.startTimers();
          }, 120);
        };

        ws.onmessage = (ev) => {
          const bytes = new Uint8Array(ev.data);
          parsePackets(bytes, (text) => {
            try {
              const msg = JSON.parse(text);
              if (!msg || !msg.sender || msg.sender === this.clientId) return;

              if (msg.type === "HELLO" || msg.type === "PING_PEER") {
                this.peers.set(msg.sender, Date.now());
                this.emitStatus("connected");
                if (msg.type === "HELLO") {
                  this.send({ type: "PING_PEER" });
                  if (typeof this.onMessage === "function") this.onMessage(msg);
                }
                return;
              }
              if (msg.type === "BYE") {
                this.peers.delete(msg.sender);
                this.emitStatus("connected");
                return;
              }

              this.peers.set(msg.sender, Date.now());
              this.emitStatus("connected");
              if (typeof this.onMessage === "function") {
                this.onMessage(msg);
              }
            } catch {}
          });
        };

        ws.onerror = () => {
          clearTimeout(connectTimeout);
        };

        ws.onclose = () => {
          clearTimeout(connectTimeout);
          const wasCurrent = this.ws === ws;
          this.stopTimers();
          this.connected = false;
          if (wasCurrent) {
            this.brokerIdx++;
            this.emitStatus("reconnecting");
            this.reconnectTimer = setTimeout(() => this.connect(), 2500);
          }
        };
      } catch {
        this.brokerIdx++;
        this.emitStatus("reconnecting");
        this.reconnectTimer = setTimeout(() => this.connect(), 3000);
      }
    }

    startTimers() {
      this.stopTimers();
      this.pingTimer = setInterval(() => {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(buildPingPacket());
        }
      }, 24000);
      this.heartbeatTimer = setInterval(() => {
        this.send({ type: "PING_PEER" });
        this.emitStatus("connected");
      }, 7000);
    }

    stopTimers() {
      clearInterval(this.pingTimer);
      clearInterval(this.heartbeatTimer);
      clearTimeout(this.reconnectTimer);
    }

    disconnect(sendBye = true) {
      if (sendBye && this.connected) {
        this.send({ type: "BYE" });
      }
      this.stopTimers();
      this.connected = false;
      this.peers.clear();
      if (this.ws) {
        const old = this.ws;
        this.ws = null;
        try { old.close(); } catch {}
      }
    }

    switchRoom(newRoomId) {
      const clean = (newRoomId || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 16);
      if (!clean) return false;
      this.roomId = clean;
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("room", clean);
        window.history.replaceState({}, "", url.toString());
        localStorage.setItem("df_last_room", clean);
      } catch {}
      this.connect();
      return true;
    }

    send(payload) {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
      try {
        const body = JSON.stringify({ ...payload, sender: this.clientId, ts: Date.now() });
        this.ws.send(buildPublishPacket(this.getTopic(), body));
        return true;
      } catch {
        return false;
      }
    }
  }

  window.SquadSync = SquadSync;
})();
