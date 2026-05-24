import { useState, useEffect, useRef, useCallback } from 'react';
import Peer, { MediaConnection, DataConnection } from 'peerjs';

export interface PeerInfo {
  id: string;
  email: string;
  displayName: string;
  stream?: MediaStream;
  handRaised?: boolean;
}

export interface PendingRequest {
  peerId: string;
  email: string;
  displayName: string;
  arrivedAt: Date;
}

export type WaitingState = 'waiting' | 'admitted' | 'rejected';

type DataMsg =
  | { type: 'user_info'; email: string; displayName: string }
  | { type: 'peer_list'; peers: { id: string; email: string; displayName: string }[] }
  | { type: 'ai_speak'; text: string; msgId: string }
  | { type: 'host_cmd'; cmd: 'mute_all' | 'unmute_all' | 'cam_on_all' | 'cam_off_all' }
  | { type: 'peer_joined'; id: string; email: string; displayName: string }
  | { type: 'peer_left'; id: string }
  | { type: 'reaction'; emoji: string; fromName: string }
  | { type: 'raise_hand'; fromId: string; fromName: string; raised: boolean }
  | { type: 'join_request'; email: string; displayName: string }
  | { type: 'join_admitted' }
  | { type: 'join_rejected' }
  | { type: 'transcript_segment'; speakerName: string; text: string; timestamp: number };

export interface WebRTCCallbacks {
  onAiSpeak?: (text: string, msgId: string) => void;
  onReaction?: (emoji: string, fromName: string) => void;
  onRaiseHand?: (fromId: string, fromName: string, raised: boolean) => void;
  onTranscriptSegment?: (speakerName: string, text: string, timestamp: number) => void;
}

export function useWebRTC(
  roomId: string,
  isHost: boolean,
  userEmail: string,
  callbacks: WebRTCCallbacks = {},
) {
  const displayName = userEmail.split('@')[0] || userEmail;

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [isHandRaised, setIsHandRaised] = useState(false);
  // Host: waiting requests; Guest: admission state
  const [pendingRequests, setPendingRequests] = useState<PendingRequest[]>([]);
  const [waitingState, setWaitingState] = useState<WaitingState>(isHost ? 'admitted' : 'waiting');

  const peerRef = useRef<Peer | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const mediaConns = useRef<Map<string, MediaConnection>>(new Map());
  const dataConns = useRef<Map<string, DataConnection>>(new Map());
  const isScreenSharingRef = useRef(false);
  const hostPeerRegistry = useRef<{ id: string; email: string; displayName: string }[]>([]);
  const callbacksRef = useRef(callbacks);
  useEffect(() => { callbacksRef.current = callbacks; });
  const myDisplayNameRef = useRef(displayName);
  useEffect(() => { myDisplayNameRef.current = displayName; });
  const localStreamReadyRef = useRef<MediaStream | null>(null);

  const send = useCallback((conn: DataConnection, msg: DataMsg) => {
    try { if (conn.open) conn.send(msg); } catch { /* ignore */ }
  }, []);

  const broadcast = useCallback((msg: DataMsg) => {
    dataConns.current.forEach((conn) => send(conn, msg));
  }, [send]);

  const broadcastAiSpeak = useCallback((text: string, msgId: string) => {
    broadcast({ type: 'ai_speak', text, msgId });
  }, [broadcast]);

  const broadcastReaction = useCallback((emoji: string) => {
    broadcast({ type: 'reaction', emoji, fromName: myDisplayNameRef.current });
  }, [broadcast]);

  const broadcastTranscriptSegment = useCallback((text: string) => {
    broadcast({ type: 'transcript_segment', speakerName: myDisplayNameRef.current, text, timestamp: Date.now() });
  }, [broadcast]);

  const toggleRaiseHand = useCallback(() => {
    setIsHandRaised((prev) => {
      const next = !prev;
      broadcast({ type: 'raise_hand', fromId: peerRef.current?.id ?? '', fromName: myDisplayNameRef.current, raised: next });
      return next;
    });
  }, [broadcast]);

  // ── Guest: start media call after being admitted ───────────────────────────
  const initiateMediaAsGuest = useCallback((stream: MediaStream) => {
    const peer = peerRef.current;
    if (!peer) return;
    const call = peer.call(roomId, stream);
    if (call) {
      call.on('stream', (rs) => {
        setPeers((prev) => prev.some((p) => p.id === roomId) ? prev :
          [...prev, { id: roomId, email: roomId, displayName: 'Host', stream: rs }]);
      });
      call.on('close', () => { setPeers((prev) => prev.filter((p) => p.id !== roomId)); mediaConns.current.delete(roomId); });
      mediaConns.current.set(roomId, call);
    }
  }, [roomId]);

  // ── Host: admit a guest ────────────────────────────────────────────────────
  const admitPeer = useCallback((peerId: string) => {
    const dc = dataConns.current.get(peerId);
    if (!dc) return;
    // Send current peer list to the newly admitted guest
    const currentPeers = hostPeerRegistry.current.filter((p) => p.id !== peerId);
    send(dc, { type: 'peer_list', peers: currentPeers });
    send(dc, { type: 'join_admitted' });
    // Broadcast to all existing peers that someone new joined
    const reqInfo = pendingRequests.find((r) => r.peerId === peerId);
    broadcast({ type: 'peer_joined', id: peerId, email: reqInfo?.email ?? peerId, displayName: reqInfo?.displayName ?? 'Guest' });
    // Add to host registry
    hostPeerRegistry.current.push({ id: peerId, email: reqInfo?.email ?? peerId, displayName: reqInfo?.displayName ?? 'Guest' });
    setPendingRequests((prev) => prev.filter((r) => r.peerId !== peerId));
  }, [send, broadcast, pendingRequests]);

  // ── Host: reject a guest ───────────────────────────────────────────────────
  const rejectPeer = useCallback((peerId: string) => {
    const dc = dataConns.current.get(peerId);
    if (dc) send(dc, { type: 'join_rejected' });
    setPendingRequests((prev) => prev.filter((r) => r.peerId !== peerId));
    setTimeout(() => {
      dataConns.current.get(peerId)?.close();
      dataConns.current.delete(peerId);
    }, 1000);
  }, [send]);

  // ── Data message handler ───────────────────────────────────────────────────
  const handleDataMessage = useCallback((msg: DataMsg, fromId: string) => {
    const cb = callbacksRef.current;

    if (msg.type === 'join_request') {
      // Host receives join request → add to pending
      if (isHost) {
        setPendingRequests((prev) => {
          if (prev.some((r) => r.peerId === fromId)) return prev;
          return [...prev, { peerId: fromId, email: msg.email, displayName: msg.displayName, arrivedAt: new Date() }];
        });
      }
    } else if (msg.type === 'join_admitted') {
      setWaitingState('admitted');
      // Now initiate media call
      const stream = localStreamReadyRef.current;
      if (stream) initiateMediaAsGuest(stream);
    } else if (msg.type === 'join_rejected') {
      setWaitingState('rejected');
    } else if (msg.type === 'user_info') {
      setPeers((prev) => prev.map((p) => p.id === fromId ? { ...p, email: msg.email, displayName: msg.displayName } : p));
    } else if (msg.type === 'peer_list') {
      msg.peers.forEach(({ id, email: pEmail, displayName: pName }) => {
        if (id === peerRef.current?.id || mediaConns.current.has(id)) return;
        const stream = localStreamRef.current;
        if (!stream || !peerRef.current) return;
        const call = peerRef.current.call(id, stream);
        call.on('stream', (rs) => {
          setPeers((prev) => prev.some((p) => p.id === id) ? prev :
            [...prev, { id, email: pEmail, displayName: pName, stream: rs }]);
        });
        call.on('close', () => { setPeers((prev) => prev.filter((p) => p.id !== id)); mediaConns.current.delete(id); });
        mediaConns.current.set(id, call);
        const dc = peerRef.current!.connect(id, { reliable: true });
        dc.on('open', () => { send(dc, { type: 'user_info', email: userEmail, displayName }); dataConns.current.set(id, dc); });
        dc.on('data', (d) => handleDataMessage(d as DataMsg, id));
        dc.on('close', () => dataConns.current.delete(id));
      });
    } else if (msg.type === 'peer_joined') {
      const { id, email: pEmail, displayName: pName } = msg;
      if (id === peerRef.current?.id || mediaConns.current.has(id)) return;
      const stream = localStreamRef.current;
      if (!stream || !peerRef.current) return;
      const call = peerRef.current.call(id, stream);
      call.on('stream', (rs) => {
        setPeers((prev) => prev.some((p) => p.id === id) ? prev :
          [...prev, { id, email: pEmail, displayName: pName, stream: rs }]);
      });
      call.on('close', () => { setPeers((prev) => prev.filter((p) => p.id !== id)); mediaConns.current.delete(id); });
      mediaConns.current.set(id, call);
    } else if (msg.type === 'peer_left') {
      setPeers((prev) => prev.filter((p) => p.id !== msg.id));
    } else if (msg.type === 'ai_speak') {
      cb.onAiSpeak?.(msg.text, msg.msgId);
    } else if (msg.type === 'reaction') {
      cb.onReaction?.(msg.emoji, msg.fromName);
    } else if (msg.type === 'raise_hand') {
      cb.onRaiseHand?.(msg.fromId, msg.fromName, msg.raised);
      setPeers((prev) => prev.map((p) => p.id === msg.fromId ? { ...p, handRaised: msg.raised } : p));
    } else if (msg.type === 'transcript_segment') {
      cb.onTranscriptSegment?.(msg.speakerName, msg.text, msg.timestamp);
    } else if (msg.type === 'host_cmd') {
      const stream = localStreamRef.current;
      if (!stream) return;
      const cmd = (msg as { type: 'host_cmd'; cmd: string }).cmd;
      if (cmd === 'mute_all') { stream.getAudioTracks().forEach((t) => { t.enabled = false; }); setIsMuted(true); }
      else if (cmd === 'unmute_all') { stream.getAudioTracks().forEach((t) => { t.enabled = true; }); setIsMuted(false); }
      else if (cmd === 'cam_on_all') { stream.getVideoTracks().forEach((t) => { t.enabled = true; }); setIsVideoOff(false); }
      else if (cmd === 'cam_off_all') { stream.getVideoTracks().forEach((t) => { t.enabled = false; }); setIsVideoOff(true); }
    }
  }, [isHost, userEmail, displayName, send, initiateMediaAsGuest]);

  // ── Main init ──────────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      // Always try to get media (needed for both host and admitted guests)
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: { echoCancellation: true, noiseSuppression: true, sampleRate: 44100 },
        });
      } catch {
        try { stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }); }
        catch {
          try { stream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true }); }
          catch (err: any) {
            if (!cancelled) {
              if (err.name === 'NotAllowedError') { setPermissionDenied(true); setError('Camera/mic access denied. Allow in browser settings and refresh.'); }
              else { setError(`Media error: ${err.message}`); }
            }
            return;
          }
        }
      }
      if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }

      localStreamRef.current = stream;
      localStreamReadyRef.current = stream;
      setLocalStream(stream);

      const peerId = isHost ? roomId : `${roomId}-${Math.random().toString(36).substring(2, 7)}`;
      const peer = new Peer(peerId, {
        config: { iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
          { urls: 'stun:global.stun.twilio.com:3478' },
        ]},
      });
      peerRef.current = peer;

      peer.on('open', () => {
        if (cancelled) return;
        if (!isHost) {
          // Guest: data channel only first — no media until admitted
          const dc = peer.connect(roomId, { reliable: true });
          dc.on('open', () => {
            send(dc, { type: 'join_request', email: userEmail, displayName });
            dataConns.current.set(roomId, dc);
          });
          dc.on('data', (d) => handleDataMessage(d as DataMsg, roomId));
          dc.on('close', () => {
            dataConns.current.delete(roomId);
            setWaitingState('rejected');
          });
        }
      });

      // Answer incoming media calls (host always answers; guest answers peer-to-peer after admission)
      peer.on('call', (call) => {
        call.answer(localStreamRef.current ?? stream);
        call.on('stream', (rs) => {
          setPeers((prev) => {
            if (prev.some((p) => p.id === call.peer)) return prev;
            return [...prev, { id: call.peer, email: call.peer, displayName: `Guest ${prev.length + 1}`, stream: rs }];
          });
        });
        call.on('close', () => { setPeers((prev) => prev.filter((p) => p.id !== call.peer)); mediaConns.current.delete(call.peer); });
        mediaConns.current.set(call.peer, call);
      });

      // Host: accept incoming data connections
      peer.on('connection', (dc) => {
        dc.on('open', () => {
          dataConns.current.set(dc.peer, dc);
          // Do NOT immediately admit — wait for join_request from this peer
        });
        dc.on('data', (d) => handleDataMessage(d as DataMsg, dc.peer));
        dc.on('close', () => {
          dataConns.current.delete(dc.peer);
          hostPeerRegistry.current = hostPeerRegistry.current.filter((p) => p.id !== dc.peer);
          broadcast({ type: 'peer_left', id: dc.peer });
          setPeers((prev) => prev.filter((p) => p.id !== dc.peer));
          setPendingRequests((prev) => prev.filter((r) => r.peerId !== dc.peer));
        });
      });

      peer.on('error', (err) => {
        if (cancelled) return;
        if (err.type === 'peer-unavailable') setError('Host not found. Check the room ID and try again.');
        else if (err.type !== 'browser-incompatible') setError(`Connection error: ${err.message}`);
      });
      peer.on('disconnected', () => { if (!cancelled) peer.reconnect(); });
    };

    init();
    return () => {
      cancelled = true;
      broadcast({ type: 'peer_left', id: peerRef.current?.id ?? '' });
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      peerRef.current?.destroy();
      mediaConns.current.clear();
      dataConns.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleMic = useCallback(() => {
    const s = localStreamRef.current; if (!s) return;
    const t = s.getAudioTracks()[0];
    if (t) { t.enabled = !t.enabled; setIsMuted(!t.enabled); }
  }, []);

  const toggleCamera = useCallback(() => {
    const s = localStreamRef.current; if (!s) return;
    const t = s.getVideoTracks()[0];
    if (t) { t.enabled = !t.enabled; setIsVideoOff(!t.enabled); }
  }, []);

  const replaceVideoTrack = useCallback((newTrack: MediaStreamTrack) => {
    const s = localStreamRef.current; if (!s) return;
    s.getVideoTracks().forEach((t) => { t.stop(); s.removeTrack(t); });
    s.addTrack(newTrack);
    mediaConns.current.forEach((call) => {
      const sender = call.peerConnection?.getSenders().find((sx) => sx.track?.kind === 'video');
      if (sender) sender.replaceTrack(newTrack).catch(() => {});
    });
    setLocalStream(new MediaStream([...s.getTracks()]));
  }, []);

  const stopScreenShare = useCallback(async () => {
    localStreamRef.current?.getVideoTracks().forEach((t) => t.stop());
    try {
      const cs = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      replaceVideoTrack(cs.getVideoTracks()[0]);
    } catch {}
    setIsScreenSharing(false); isScreenSharingRef.current = false;
  }, [replaceVideoTrack]);

  const startScreenShare = useCallback(async () => {
    try {
      const ss = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const track = ss.getVideoTracks()[0];
      track.onended = () => stopScreenShare();
      replaceVideoTrack(track);
      setIsScreenSharing(true); isScreenSharingRef.current = true;
    } catch (err: any) {
      if (err.name !== 'AbortError' && err.name !== 'NotAllowedError')
        setError('Screen sharing is only available on desktop browsers.');
    }
  }, [replaceVideoTrack, stopScreenShare]);

  const toggleScreenShare = useCallback(() => {
    isScreenSharingRef.current ? stopScreenShare() : startScreenShare();
  }, [startScreenShare, stopScreenShare]);

  const hostMuteAll = useCallback(() => broadcast({ type: 'host_cmd', cmd: 'mute_all' }), [broadcast]);
  const hostUnmuteAll = useCallback(() => broadcast({ type: 'host_cmd', cmd: 'unmute_all' }), [broadcast]);
  const hostCamOnAll = useCallback(() => broadcast({ type: 'host_cmd', cmd: 'cam_on_all' }), [broadcast]);
  const hostCamOffAll = useCallback(() => broadcast({ type: 'host_cmd', cmd: 'cam_off_all' }), [broadcast]);

  return {
    localStream, peers, isMuted, isVideoOff, isScreenSharing,
    error, permissionDenied, isHandRaised,
    waitingState, pendingRequests,
    toggleMic, toggleCamera, toggleScreenShare,
    broadcastAiSpeak, broadcastReaction, broadcastTranscriptSegment, toggleRaiseHand,
    admitPeer, rejectPeer,
    hostMuteAll, hostUnmuteAll, hostCamOnAll, hostCamOffAll,
  };
}
