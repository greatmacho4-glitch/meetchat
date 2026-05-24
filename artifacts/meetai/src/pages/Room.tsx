import { useState, useEffect, useRef, useCallback } from "react";
import { useLocation, useParams } from "wouter";
import { useWebRTC, PendingRequest } from "@/hooks/use-webrtc";
import { useTranscription } from "@/hooks/use-transcription";
import { useVoiceAI, VoiceAIState } from "@/hooks/use-voice-ai";
import { useAiChat, useAiSummarize } from "@workspace/api-client-react";
import {
  Mic, MicOff, Video as VideoIcon, VideoOff, MonitorUp, PhoneOff,
  Users, FileText, Sparkles, Send, Copy, AlertCircle, X,
  BookOpen, Mic2, Camera, CameraOff, Hand, Link, Check,
  CheckCircle2, XCircle, Clock, MessageSquare,
} from "lucide-react";

const STORAGE_EMAIL_KEY = 'meetai_user_email';
const REACTION_EMOJIS = ['👏', '👍', '❤️', '😂', '🎉', '😮'];
type NavPage = 'people' | 'notes' | 'ai' | 'summary' | 'conversation';

interface FloatingEmoji { id: string; emoji: string; x: number; fromName: string; }
interface ConversationEntry { id: string; speakerName: string; text: string; timestamp: Date; }

// ─── Video tile ───────────────────────────────────────────────────────────────
function VideoTile({ stream, muted = false, videoOff = false, name, large = false, handRaised = false }: {
  stream: MediaStream | null; muted?: boolean; videoOff?: boolean;
  name: string; large?: boolean; handRaised?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (videoRef.current) videoRef.current.srcObject = stream; }, [stream]);
  return (
    <div className={`relative rounded-2xl overflow-hidden bg-[hsl(220,25%,6%)] border border-white/8 flex items-center justify-center ${large ? 'w-full h-full' : 'aspect-video'} shadow-2xl`}>
      {videoOff || !stream ? (
        <div className="flex flex-col items-center gap-3">
          <div className="w-16 h-16 rounded-full bg-primary/15 border border-primary/25 flex items-center justify-center">
            <span className="text-2xl font-bold text-primary/80">{name[0]?.toUpperCase()}</span>
          </div>
          <span className="text-xs text-white/30 font-medium">{name}</span>
        </div>
      ) : (
        <video ref={videoRef} autoPlay playsInline muted={muted} className="w-full h-full object-cover" />
      )}
      <div className="absolute bottom-2 left-2 flex items-center gap-1.5">
        <span className="text-xs font-medium text-white/80 bg-black/60 backdrop-blur-sm px-2.5 py-1 rounded-lg border border-white/8 shadow-lg">{name}</span>
        {muted && <span className="bg-red-500/80 rounded-full p-1 shadow-lg"><MicOff className="w-2.5 h-2.5 text-white" /></span>}
      </div>
      {handRaised && (
        <div className="absolute top-2 right-2 bg-amber-400/90 backdrop-blur-sm rounded-full px-2.5 py-1 flex items-center gap-1 shadow-lg animate-bounce">
          <span className="text-sm leading-none">✋</span>
          <span className="text-[10px] font-bold text-amber-900 hidden sm:inline">Hand raised</span>
        </div>
      )}
    </div>
  );
}

// ─── AI orb overlay ───────────────────────────────────────────────────────────
function AiOrbOverlay({ state, transcript }: { state: VoiceAIState; transcript: string }) {
  if (state === 'idle') return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none">
      <div className="flex flex-col items-center gap-5">
        <div className="glowing-orb" style={{
          width: state === 'speaking' ? 160 : state === 'processing' ? 90 : 130,
          height: state === 'speaking' ? 160 : state === 'processing' ? 90 : 130,
          transition: 'all 0.4s cubic-bezier(0.34,1.56,0.64,1)',
          animationDuration: state === 'speaking' ? '0.7s' : state === 'listening' ? '1.4s' : '3s',
        }} />
        <div className="bg-[hsl(220,25%,8%)]/90 backdrop-blur-xl border border-white/10 rounded-2xl px-6 py-3 text-center shadow-2xl">
          <p className="text-sm font-semibold text-primary uppercase tracking-widest">
            {state === 'listening' ? '● Listening' : state === 'processing' ? '◌ Thinking' : '▶ Speaking'}
          </p>
          {state === 'listening' && transcript && <p className="text-xs text-white/40 mt-1 max-w-xs truncate">{transcript}</p>}
          {state === 'listening' && <p className="text-[10px] text-white/20 mt-1">10 seconds of silence → AI responds</p>}
        </div>
      </div>
    </div>
  );
}

// ─── Floating reactions ───────────────────────────────────────────────────────
function FloatingReactions({ items }: { items: FloatingEmoji[] }) {
  return (
    <div className="fixed bottom-28 right-12 w-44 h-72 pointer-events-none z-40 overflow-visible">
      {items.map((item) => (
        <div key={item.id} className="reaction-float" style={{ left: item.x }} title={item.fromName}>{item.emoji}</div>
      ))}
    </div>
  );
}

// ─── Waiting room (guest) ─────────────────────────────────────────────────────
function WaitingRoom({ displayName, roomId, onCancel }: { displayName: string; roomId: string; onCancel: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center h-screen bg-[hsl(220,25%,6%)] px-6">
      <div className="flex flex-col items-center gap-8 max-w-sm w-full text-center">
        <div className="relative">
          <div className="w-20 h-20 rounded-full bg-primary/15 border-2 border-primary/30 flex items-center justify-center waiting-pulse">
            <span className="text-3xl font-bold text-primary/80">{displayName[0]?.toUpperCase()}</span>
          </div>
          <div className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-amber-400 flex items-center justify-center shadow-lg">
            <Clock className="w-4 h-4 text-amber-900" />
          </div>
        </div>

        <div className="space-y-2">
          <h2 className="text-xl font-bold text-white">Waiting to join</h2>
          <p className="text-sm text-white/50">
            <span className="text-white/80 font-medium">{displayName}</span>, the host has been notified.<br />
            You'll be admitted shortly.
          </p>
          <div className="flex items-center justify-center gap-2 mt-2">
            <div className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce" style={{ animationDelay: '0ms' }} />
            <div className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce" style={{ animationDelay: '200ms' }} />
            <div className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce" style={{ animationDelay: '400ms' }} />
          </div>
        </div>

        <div className="bg-white/5 border border-white/8 rounded-2xl px-5 py-3 w-full">
          <p className="text-[11px] text-white/30 mb-1">Room ID</p>
          <p className="text-base font-mono font-bold text-white tracking-widest">{roomId}</p>
        </div>

        <button onClick={onCancel}
          className="text-sm text-white/30 hover:text-white/60 transition-colors underline underline-offset-2">
          Leave waiting room
        </button>
      </div>
    </div>
  );
}

// ─── Rejected screen ──────────────────────────────────────────────────────────
function RejectedScreen({ onBack }: { onBack: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center h-screen bg-[hsl(220,25%,6%)] px-6">
      <div className="flex flex-col items-center gap-6 max-w-sm text-center">
        <div className="w-16 h-16 rounded-full bg-red-500/10 border border-red-500/30 flex items-center justify-center">
          <XCircle className="w-8 h-8 text-red-400" />
        </div>
        <div>
          <h2 className="text-xl font-bold text-white mb-2">Access Denied</h2>
          <p className="text-sm text-white/40">The host did not admit you to this meeting.</p>
        </div>
        <button onClick={onBack}
          className="px-6 py-2.5 rounded-xl bg-white/10 border border-white/10 text-sm font-semibold text-white hover:bg-white/15 transition-all">
          Back to Lobby
        </button>
      </div>
    </div>
  );
}

// ─── Admission notification card ──────────────────────────────────────────────
function AdmissionCard({ req, onAdmit, onReject }: { req: PendingRequest; onAdmit: () => void; onReject: () => void }) {
  return (
    <div className="flex items-center gap-3 bg-[hsl(220,20%,13%)] border border-white/10 rounded-2xl p-3 shadow-2xl w-full">
      <div className="w-10 h-10 rounded-full bg-primary/15 border border-primary/25 flex items-center justify-center shrink-0">
        <span className="text-base font-bold text-primary/80">{req.displayName[0]?.toUpperCase()}</span>
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-white truncate">{req.displayName}</p>
        <p className="text-[11px] text-white/30 truncate">{req.email}</p>
      </div>
      <div className="flex gap-1.5 shrink-0">
        <button onClick={onAdmit}
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary/80 transition-all shadow-lg shadow-primary/20">
          <CheckCircle2 className="w-3.5 h-3.5" /> Admit
        </button>
        <button onClick={onReject}
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-500/15 border border-red-500/25 text-red-400 text-xs font-semibold hover:bg-red-500/25 transition-all">
          <XCircle className="w-3.5 h-3.5" /> Deny
        </button>
      </div>
    </div>
  );
}

// ─── Room ─────────────────────────────────────────────────────────────────────
export default function Room() {
  const params = useParams();
  const roomId = params.roomId ?? 'lobby';
  const [, setLocation] = useLocation();
  const isHost = typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('host') === 'true';

  const userEmail = localStorage.getItem(STORAGE_EMAIL_KEY) || 'guest@meet.ai';
  const displayName = userEmail.split('@')[0] || userEmail;

  const [activePage, setActivePage] = useState<NavPage | null>(null);
  const [hideAiFromGuests, setHideAiFromGuests] = useState(false);
  const [floatingEmojis, setFloatingEmojis] = useState<FloatingEmoji[]>([]);
  const [showReactionBar, setShowReactionBar] = useState(false);
  const [handNotification, setHandNotification] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);

  // Meeting timer
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => { const t = setInterval(() => setElapsed((s) => s + 1), 1000); return () => clearInterval(t); }, []);
  const fmtTime = (s: number) => `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  // Live conversation log
  const [conversationLog, setConversationLog] = useState<ConversationEntry[]>([]);
  const convScrollRef = useRef<HTMLDivElement | null>(null);
  const prevNotesLenRef = useRef(0);

  const [aiMessage, setAiMessage] = useState('');
  const [aiHistory, setAiHistory] = useState<{ role: 'user' | 'assistant'; text: string }[]>([]);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const [summaryMode, setSummaryMode] = useState<'standard' | 'book'>('standard');
  const [summaryResult, setSummaryResult] = useState('');
  const [copied, setCopied] = useState(false);

  const aiChatMutation = useAiChat();
  const aiSummarizeMutation = useAiSummarize();

  const { notes, transcript, isRecording, start: startTranscription,
    stop: stopTranscription, clear: clearNotes } = useTranscription();

  const spawnReaction = useCallback((emoji: string, fromName: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).substring(2, 5)}`;
    const x = 8 + Math.random() * 100;
    setFloatingEmojis((prev) => [...prev, { id, emoji, x, fromName }]);
    setTimeout(() => setFloatingEmojis((prev) => prev.filter((e) => e.id !== id)), 3800);
  }, []);

  const handleSendToAI = useCallback(async (text: string): Promise<string> => {
    return new Promise((resolve, reject) => {
      setAiHistory((h) => [...h, { role: 'user', text }]);
      aiChatMutation.mutate(
        { data: { message: text, context: transcript, roomId } },
        { onSuccess: (d) => { setAiHistory((h) => [...h, { role: 'assistant', text: d.reply }]); resolve(d.reply); }, onError: () => reject(new Error('AI error')) },
      );
    });
  }, [aiChatMutation, transcript, roomId]);

  const broadcastRef = useRef<(text: string, msgId: string) => void>(() => {});
  const handleAIReply = useCallback((text: string, msgId: string) => {
    voiceAI.speakReply(text, msgId);
    broadcastRef.current(text, msgId);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const voiceAI = useVoiceAI({ onSendToAI: handleSendToAI, onAIReply: handleAIReply });

  const {
    localStream, peers, isMuted, isVideoOff, isScreenSharing,
    error, permissionDenied, isHandRaised,
    waitingState, pendingRequests,
    toggleMic, toggleCamera, toggleScreenShare,
    broadcastAiSpeak, broadcastReaction, broadcastTranscriptSegment, toggleRaiseHand,
    admitPeer, rejectPeer,
    hostMuteAll, hostUnmuteAll, hostCamOnAll, hostCamOffAll,
  } = useWebRTC(roomId, isHost, userEmail, {
    onAiSpeak: useCallback((t: string, m: string) => voiceAI.speakReply(t, m), [voiceAI]),
    onReaction: useCallback((e: string, n: string) => spawnReaction(e, n), [spawnReaction]),
    onRaiseHand: useCallback((_id: string, name: string, raised: boolean) => {
      if (raised) { setHandNotification(`✋ ${name} raised their hand`); setTimeout(() => setHandNotification(null), 4000); }
    }, []),
    onTranscriptSegment: useCallback((speakerName: string, text: string, timestamp: number) => {
      setConversationLog((prev) => [...prev, { id: `${timestamp}-${Math.random()}`, speakerName, text, timestamp: new Date(timestamp) }]);
    }, []),
  });

  // Broadcast new local notes as conversation segments to all peers
  useEffect(() => {
    if (notes.length > prevNotesLenRef.current) {
      const newNotes = notes.slice(prevNotesLenRef.current);
      newNotes.forEach((n) => {
        broadcastTranscriptSegment(n.text);
        setConversationLog((prev) => [...prev, { id: n.id, speakerName: displayName, text: n.text, timestamp: n.timestamp }]);
      });
    }
    prevNotesLenRef.current = notes.length;
  }, [notes, broadcastTranscriptSegment, displayName]);

  useEffect(() => { broadcastRef.current = broadcastAiSpeak; }, [broadcastAiSpeak]);
  useEffect(() => { if (chatScrollRef.current) chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight; }, [aiHistory]);
  useEffect(() => { if (convScrollRef.current) convScrollRef.current.scrollTop = convScrollRef.current.scrollHeight; }, [conversationLog]);

  const canSeeAi = isHost || !hideAiFromGuests;

  const handleTextAsk = () => {
    const msg = aiMessage.trim(); if (!msg) return;
    setAiMessage('');
    handleSendToAI(msg).then((reply) => {
      const msgId = `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      voiceAI.speakReply(reply, msgId); broadcastAiSpeak(reply, msgId);
    }).catch(() => {});
  };

  const sendReaction = (emoji: string) => {
    spawnReaction(emoji, displayName); broadcastReaction(emoji); setShowReactionBar(false);
  };

  const copyInviteLink = () => {
    const url = `${window.location.origin}${window.location.pathname.replace(/\/room\/.*/, '')}/room/${roomId}`;
    navigator.clipboard.writeText(url);
    setLinkCopied(true); setTimeout(() => setLinkCopied(false), 2500);
  };

  // ── Waiting state screens ────────────────────────────────────────────────────
  if (!isHost && waitingState === 'waiting') {
    return <WaitingRoom displayName={displayName} roomId={roomId} onCancel={() => setLocation('/')} />;
  }
  if (!isHost && waitingState === 'rejected') {
    return <RejectedScreen onBack={() => setLocation('/')} />;
  }

  const allTiles = [
    { id: 'me', name: `${displayName} (You)`, stream: localStream, muted: true, videoOff: isVideoOff, handRaised: isHandRaised },
    ...peers.map((p) => ({ id: p.id, name: p.displayName || p.email.split('@')[0], stream: p.stream ?? null, muted: false, videoOff: false, handRaised: p.handRaised ?? false })),
  ];
  const gridCols = allTiles.length === 1 ? 'grid-cols-1' : allTiles.length === 2 ? 'grid-cols-2'
    : allTiles.length <= 4 ? 'grid-cols-2' : allTiles.length <= 6 ? 'grid-cols-3' : 'grid-cols-4';

  const navItems: { id: NavPage; label: string; icon: any; hidden?: boolean }[] = [
    { id: 'people', label: 'People', icon: Users },
    { id: 'notes', label: 'Notes', icon: FileText },
    { id: 'conversation', label: 'Live', icon: MessageSquare },
    { id: 'ai', label: 'AI Chat', icon: Sparkles, hidden: !canSeeAi },
    { id: 'summary', label: 'Summary', icon: BookOpen, hidden: !canSeeAi },
  ];

  return (
    <div className="flex flex-col h-screen bg-[hsl(220,25%,6%)] text-white overflow-hidden">

      <AiOrbOverlay state={voiceAI.voiceState} transcript={voiceAI.activeTranscript} />
      <FloatingReactions items={floatingEmojis} />

      {/* Raise hand notification */}
      {handNotification && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-40 bg-amber-400/95 text-amber-900 font-bold text-sm px-5 py-2.5 rounded-full shadow-2xl border border-amber-300/60 animate-bounce">
          {handNotification}
        </div>
      )}

      {/* Admission notifications — top-right stack */}
      {isHost && pendingRequests.length > 0 && (
        <div className="fixed top-16 right-4 z-40 flex flex-col gap-2 w-80">
          <div className="flex items-center gap-2 mb-1">
            <div className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
            <span className="text-xs font-bold text-amber-400 uppercase tracking-widest">
              {pendingRequests.length} waiting to join
            </span>
          </div>
          {pendingRequests.map((req) => (
            <AdmissionCard key={req.peerId} req={req}
              onAdmit={() => admitPeer(req.peerId)}
              onReject={() => rejectPeer(req.peerId)}
            />
          ))}
        </div>
      )}

      {/* ── Header ───────────────────────────────────────────────────────────── */}
      <header className="h-13 shrink-0 flex items-center justify-between px-4 py-2 border-b border-white/8 bg-[hsl(220,20%,9%)]/80 backdrop-blur-xl z-10">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
          <span className="text-sm font-bold text-white hidden sm:block tracking-tight">MeetAI</span>
          <div className="flex items-center gap-1.5 bg-white/5 border border-white/8 rounded-lg px-2.5 py-1">
            <span className="text-xs font-mono text-white/50 tracking-widest">{roomId}</span>
            <button onClick={copyInviteLink} title="Copy invite link"
              className="text-white/30 hover:text-primary transition-colors ml-1">
              {linkCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Link className="w-3 h-3" />}
            </button>
          </div>
          {isHost && <span className="text-[10px] font-bold uppercase tracking-widest bg-primary/15 text-primary px-2 py-0.5 rounded-full border border-primary/20 shrink-0">Host</span>}
          {isHost && pendingRequests.length > 0 && (
            <span className="w-5 h-5 rounded-full bg-amber-400 text-amber-900 text-[10px] font-bold flex items-center justify-center animate-bounce">{pendingRequests.length}</span>
          )}
          <span className="hidden sm:flex items-center gap-1 text-xs font-mono font-bold text-white/40 bg-white/5 border border-white/8 px-2.5 py-1 rounded-lg tabular-nums">
            <Clock className="w-3 h-3 shrink-0" />{fmtTime(elapsed)}
          </span>
        </div>

        <nav className="flex items-center gap-0.5">
          {navItems.filter((n) => !n.hidden).map((item) => (
            <button key={item.id} onClick={() => setActivePage(activePage === item.id ? null : item.id)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${activePage === item.id ? 'bg-primary/15 text-primary border border-primary/25' : 'text-white/35 hover:text-white/70 hover:bg-white/5'}`}>
              <item.icon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 min-w-0">
          {voiceAI.voiceState !== 'idle' && (
            <div className="flex items-center gap-1.5 bg-primary/10 border border-primary/25 px-2.5 py-1 rounded-full animate-pulse">
              <div className="glowing-orb w-3.5 h-3.5" />
              <span className="text-[10px] text-primary font-semibold hidden sm:inline">
                {voiceAI.voiceState === 'listening' ? 'Listening' : voiceAI.voiceState === 'processing' ? 'Thinking' : 'Speaking'}
              </span>
              <button onClick={voiceAI.stopSpeaking} className="text-white/30 hover:text-white ml-0.5"><X className="w-3 h-3" /></button>
            </div>
          )}
          <span className="text-xs text-white/25 truncate max-w-[80px] hidden sm:block">{displayName}</span>
        </div>
      </header>

      {/* ── Body ─────────────────────────────────────────────────────────────── */}
      <div className="flex flex-1 min-h-0">
        <main className="flex-1 flex flex-col min-w-0 overflow-hidden">

          {(error || permissionDenied) && (
            <div className="mx-4 mt-3 flex items-start gap-3 bg-red-950/50 border border-red-500/25 text-red-300 rounded-xl p-3 text-xs shrink-0">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-400" />
              <div>
                <p className="font-bold mb-0.5">{permissionDenied ? 'Camera / mic permission required' : 'Connection error'}</p>
                <p className="text-red-400/70">{error}</p>
                {permissionDenied && <p className="mt-1 text-red-400/50">Click the camera icon in your address bar → Allow → Refresh</p>}
              </div>
            </div>
          )}

          {/* Screen share layout */}
          {isScreenSharing && (
            <div className="flex-1 relative overflow-hidden bg-black m-3 rounded-2xl border border-white/8">
              <VideoTile stream={localStream} name={`${displayName} (Screen)`} muted large />
              {peers.length > 0 && (
                <div className="absolute bottom-3 left-3 right-3 flex gap-2 overflow-x-auto pb-1">
                  {peers.map((p) => (
                    <div key={p.id} className="w-36 shrink-0 rounded-xl overflow-hidden border border-white/15 shadow-xl">
                      <VideoTile stream={p.stream ?? null} name={p.displayName} handRaised={p.handRaised} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Normal grid */}
          {!isScreenSharing && (
            <div className="flex-1 overflow-y-auto p-3">
              <div className={`grid ${gridCols} gap-3`}>
                {allTiles.map((tile) => (
                  <VideoTile key={tile.id} stream={tile.stream} muted={tile.muted}
                    videoOff={tile.videoOff} name={tile.name} handRaised={tile.handRaised} />
                ))}
                {allTiles.length === 1 && (
                  <div className="flex flex-col items-center justify-center aspect-video rounded-2xl border-2 border-dashed border-white/8 text-white/15 gap-4">
                    <Users className="w-10 h-10" />
                    <div className="text-center space-y-2">
                      <p className="text-sm font-medium text-white/30">Waiting for others to join</p>
                      <button onClick={copyInviteLink}
                        className="flex items-center gap-2 mx-auto px-4 py-2 rounded-xl bg-primary/10 border border-primary/20 text-primary text-xs font-semibold hover:bg-primary/20 transition-all">
                        {linkCopied ? <Check className="w-3.5 h-3.5" /> : <Link className="w-3.5 h-3.5" />}
                        {linkCopied ? 'Link copied!' : 'Copy invite link'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Control bar */}
          <div className="shrink-0 border-t border-white/8 bg-[hsl(220,20%,9%)]/80 backdrop-blur-xl">
            {showReactionBar && (
              <div className="flex items-center justify-center gap-3 py-3 px-4 border-b border-white/8">
                {REACTION_EMOJIS.map((emoji) => (
                  <button key={emoji} onClick={() => sendReaction(emoji)}
                    className="text-2xl hover:scale-130 active:scale-150 transition-transform duration-100 select-none p-1 filter hover:drop-shadow-lg">
                    {emoji}
                  </button>
                ))}
                <button onClick={() => setShowReactionBar(false)} className="text-white/25 hover:text-white ml-2 transition-colors"><X className="w-4 h-4" /></button>
              </div>
            )}
            <div className="flex items-center justify-center gap-2 py-3 px-4">
              <CtrlBtn onClick={toggleMic} active={!isMuted} activeColor="red" label={isMuted ? 'Unmute' : 'Mute'}>
                {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </CtrlBtn>
              <CtrlBtn onClick={toggleCamera} active={!isVideoOff} activeColor="red" label={isVideoOff ? 'Camera' : 'Camera'}>
                {isVideoOff ? <VideoOff className="w-5 h-5" /> : <VideoIcon className="w-5 h-5" />}
              </CtrlBtn>
              <CtrlBtn onClick={toggleScreenShare} active={isScreenSharing} activeColor="primary" label="Screen">
                <MonitorUp className="w-5 h-5" />
              </CtrlBtn>
              <CtrlBtn onClick={toggleRaiseHand} active={isHandRaised} activeColor="primary" label="Raise hand">
                <Hand className="w-5 h-5" />
              </CtrlBtn>
              <CtrlBtn onClick={() => setShowReactionBar((v) => !v)} active={showReactionBar} activeColor="primary" label="React">
                <span className="text-lg leading-none">👏</span>
              </CtrlBtn>
              {canSeeAi && (
                <CtrlBtn
                  onClick={voiceAI.voiceState === 'listening' ? voiceAI.stopManualListening : voiceAI.startManualListening}
                  active={voiceAI.voiceState === 'listening'} activeColor="primary" label="Ask AI">
                  <Mic2 className="w-5 h-5" />
                </CtrlBtn>
              )}
              <div className="w-px h-8 bg-white/8 mx-1" />
              <button onClick={() => setLocation('/')}
                className="w-12 h-12 rounded-full flex items-center justify-center bg-red-500 hover:bg-red-600 text-white transition-all shadow-lg shadow-red-500/20">
                <PhoneOff className="w-5 h-5" />
              </button>
            </div>
          </div>
        </main>

        {/* Side panel */}
        {activePage && (
          <aside className="w-80 xl:w-96 border-l border-white/8 bg-[hsl(220,20%,9%)]/60 backdrop-blur-xl flex flex-col shrink-0 overflow-hidden">
            {activePage === 'people' && (
              <PeoplePanel displayName={displayName} isHost={isHost}
                peers={peers.map((p) => ({ id: p.id, name: p.displayName || p.email.split('@')[0], handRaised: p.handRaised ?? false }))}
                hideAiFromGuests={hideAiFromGuests} onToggleHideAi={setHideAiFromGuests}
                onMuteAll={hostMuteAll} onUnmuteAll={hostUnmuteAll} onCamOnAll={hostCamOnAll} onCamOffAll={hostCamOffAll}
                total={allTiles.length}
              />
            )}
            {activePage === 'notes' && (
              <NotesPanel notes={notes} isRecording={isRecording} onStart={startTranscription} onStop={stopTranscription} onClear={clearNotes} />
            )}
            {activePage === 'conversation' && (
              <ConversationPanel log={conversationLog} scrollRef={convScrollRef}
                isRecording={isRecording} onStart={startTranscription} onStop={stopTranscription}
                onClear={() => setConversationLog([])} />
            )}
            {activePage === 'ai' && canSeeAi && (
              <AiPanel aiHistory={aiHistory} aiMessage={aiMessage} onMessageChange={setAiMessage}
                onSend={handleTextAsk} isPending={aiChatMutation.isPending} voiceState={voiceAI.voiceState}
                onStartVoice={voiceAI.startManualListening} onStopVoice={voiceAI.stopManualListening}
                onStopSpeaking={voiceAI.stopSpeaking} chatScrollRef={chatScrollRef}
                activeTranscript={voiceAI.activeTranscript}
              />
            )}
            {activePage === 'summary' && canSeeAi && (
              <SummaryPanel transcript={transcript} summaryMode={summaryMode} onModeChange={setSummaryMode}
                summaryResult={summaryResult} isPending={aiSummarizeMutation.isPending}
                onSummarize={() => aiSummarizeMutation.mutate({ data: { transcript, mode: summaryMode } }, { onSuccess: (d) => setSummaryResult(d.summary) })}
                copied={copied}
                onCopy={() => { navigator.clipboard.writeText(summaryResult); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
              />
            )}
          </aside>
        )}
      </div>
    </div>
  );
}

// ─── Shared controls ──────────────────────────────────────────────────────────
function CtrlBtn({ children, onClick, active, activeColor, label }: {
  children: React.ReactNode; onClick: () => void; active?: boolean; activeColor?: 'red' | 'primary'; label: string;
}) {
  const cls = !active ? 'bg-white/8 border-white/12 text-white/70 hover:bg-white/15 hover:text-white'
    : activeColor === 'red' ? 'bg-red-500/15 border-red-500/40 text-red-400 hover:bg-red-500/25'
    : 'bg-primary/15 border-primary/40 text-primary hover:bg-primary/25';
  return (
    <div className="flex flex-col items-center gap-0.5">
      <button onClick={onClick} title={label}
        className={`w-11 h-11 rounded-full flex items-center justify-center border transition-all ${cls}`}>
        {children}
      </button>
      <span className="text-[8px] text-white/20 uppercase tracking-wider font-medium">{label}</span>
    </div>
  );
}

function PanelHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="shrink-0 h-12 flex items-center justify-between px-4 border-b border-white/8">
      <h2 className="text-sm font-bold text-white tracking-tight">{title}</h2>
      {children}
    </div>
  );
}
function RoundAvatar({ name }: { name: string }) {
  return (
    <div className="w-9 h-9 rounded-full bg-primary/12 border border-primary/20 flex items-center justify-center shrink-0">
      <span className="text-sm font-bold text-primary/80">{name[0]?.toUpperCase()}</span>
    </div>
  );
}
function HostBadge() {
  return <span className="text-[10px] font-bold uppercase tracking-widest bg-primary/12 text-primary px-2 py-0.5 rounded-full border border-primary/20">Host</span>;
}
function HostBtn({ onClick, icon, label }: { onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button onClick={onClick}
      className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white/5 hover:bg-white/8 border border-white/8 text-xs text-white/50 hover:text-white/80 transition-all">
      {icon}<span>{label}</span>
    </button>
  );
}

function PeoplePanel({ displayName, isHost, peers, hideAiFromGuests, onToggleHideAi,
  onMuteAll, onUnmuteAll, onCamOnAll, onCamOffAll, total }: {
  displayName: string; isHost: boolean;
  peers: { id: string; name: string; handRaised: boolean }[];
  hideAiFromGuests: boolean; onToggleHideAi: (v: boolean) => void;
  onMuteAll: () => void; onUnmuteAll: () => void; onCamOnAll: () => void; onCamOffAll: () => void;
  total: number;
}) {
  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PanelHeader title={`People (${total})`} />
      <div className="flex-1 overflow-y-auto p-4 space-y-2">
        <div className="flex items-center gap-3 p-3 bg-white/4 rounded-xl border border-white/8">
          <RoundAvatar name={displayName} />
          <div className="flex-1"><p className="text-sm font-semibold text-white">{displayName}</p><p className="text-[11px] text-white/30">You</p></div>
          {isHost && <HostBadge />}
        </div>
        {peers.map((p) => (
          <div key={p.id} className="flex items-center gap-3 p-3 bg-white/4 rounded-xl border border-white/8">
            <RoundAvatar name={p.name} />
            <span className="text-sm font-medium text-white flex-1">{p.name}</span>
            {p.handRaised && <span className="text-base">✋</span>}
          </div>
        ))}
        {peers.length === 0 && <p className="text-xs text-white/20 text-center py-6">No others have joined yet.</p>}
        {isHost && (
          <div className="mt-4 p-4 bg-white/4 border border-white/8 rounded-xl space-y-4">
            <p className="text-[11px] font-bold uppercase tracking-widest text-white/25">Host Controls</p>
            <div className="flex items-center justify-between">
              <span className="text-sm text-white/50">Hide AI from Guests</span>
              <button onClick={() => onToggleHideAi(!hideAiFromGuests)}
                className={`w-11 h-6 rounded-full transition-all relative ${hideAiFromGuests ? 'bg-primary' : 'bg-white/10'}`}>
                <div className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${hideAiFromGuests ? 'left-[22px]' : 'left-0.5'}`} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <HostBtn onClick={onMuteAll} icon={<MicOff className="w-3.5 h-3.5" />} label="Mute All" />
              <HostBtn onClick={onUnmuteAll} icon={<Mic className="w-3.5 h-3.5" />} label="Unmute All" />
              <HostBtn onClick={onCamOffAll} icon={<CameraOff className="w-3.5 h-3.5" />} label="Cams Off" />
              <HostBtn onClick={onCamOnAll} icon={<Camera className="w-3.5 h-3.5" />} label="Cams On" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Conversation panel ───────────────────────────────────────────────────────
function ConversationPanel({ log, scrollRef, isRecording, onStart, onStop, onClear }: {
  log: ConversationEntry[]; scrollRef: React.RefObject<HTMLDivElement | null>;
  isRecording: boolean; onStart: () => void; onStop: () => void; onClear: () => void;
}) {
  // Group consecutive entries from the same speaker
  const grouped: { speakerName: string; entries: ConversationEntry[] }[] = [];
  log.forEach((entry) => {
    const last = grouped[grouped.length - 1];
    if (last && last.speakerName === entry.speakerName) {
      last.entries.push(entry);
    } else {
      grouped.push({ speakerName: entry.speakerName, entries: [entry] });
    }
  });

  const avatarColor = (name: string) => {
    const colors = ['bg-blue-500/20 text-blue-400', 'bg-violet-500/20 text-violet-400',
      'bg-emerald-500/20 text-emerald-400', 'bg-rose-500/20 text-rose-400',
      'bg-amber-500/20 text-amber-400', 'bg-cyan-500/20 text-cyan-400'];
    let hash = 0;
    for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
    return colors[Math.abs(hash) % colors.length];
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PanelHeader title="Live Conversation">
        <div className="flex gap-1.5">
          <button onClick={isRecording ? onStop : onStart}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${isRecording ? 'bg-red-500/15 text-red-400 border border-red-500/25' : 'bg-primary/15 text-primary border border-primary/25'}`}>
            {isRecording ? 'Stop' : 'Start'}
          </button>
          <button onClick={onClear} className="px-3 py-1.5 rounded-lg text-xs text-white/25 hover:text-white/60 bg-white/4 border border-white/8 transition-all">Clear</button>
        </div>
      </PanelHeader>

      {isRecording && (
        <div className="flex items-center gap-2 px-4 py-2 bg-emerald-500/8 border-b border-emerald-500/15 shrink-0">
          <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-xs text-emerald-400/80 font-medium">Live transcription active</span>
        </div>
      )}

      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4">
        {grouped.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-12 text-white/15 text-xs text-center">
            <MessageSquare className="w-8 h-8" />
            <p>The conversation will appear here<br />as participants speak.</p>
            <p className="text-[10px] text-white/10">Press Start to begin transcription,<br />then speak — Chrome / Edge only.</p>
          </div>
        ) : (
          grouped.map((group, gi) => (
            <div key={gi} className="flex gap-3">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-sm font-bold border border-white/10 ${avatarColor(group.speakerName)}`}>
                {group.speakerName[0]?.toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline gap-2 mb-1">
                  <span className="text-xs font-bold text-white/80">{group.speakerName}</span>
                  <span className="text-[10px] text-white/25 tabular-nums">
                    {group.entries[0].timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                </div>
                <div className="space-y-1">
                  {group.entries.map((e) => (
                    <p key={e.id} className="text-sm text-white/70 leading-relaxed">{e.text}</p>
                  ))}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function NotesPanel({ notes, isRecording, onStart, onStop, onClear }: {
  notes: { id: string; text: string; timestamp: Date }[];
  isRecording: boolean; onStart: () => void; onStop: () => void; onClear: () => void;
}) {
  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PanelHeader title="Live Notes">
        <div className="flex gap-1.5">
          <button onClick={isRecording ? onStop : onStart}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${isRecording ? 'bg-red-500/15 text-red-400 border border-red-500/25' : 'bg-primary/15 text-primary border border-primary/25'}`}>
            {isRecording ? 'Stop' : 'Start'}
          </button>
          <button onClick={onClear} className="px-3 py-1.5 rounded-lg text-xs text-white/25 hover:text-white/60 bg-white/4 border border-white/8 transition-all">Clear</button>
        </div>
      </PanelHeader>
      {isRecording && (
        <div className="flex items-center gap-2 px-4 py-2 bg-red-500/8 border-b border-red-500/15 shrink-0">
          <div className="w-2 h-2 rounded-full bg-red-400 animate-pulse" />
          <span className="text-xs text-red-400/80 font-medium">Recording…</span>
        </div>
      )}
      <div className="flex-1 overflow-y-auto p-4 space-y-2 font-mono text-sm">
        {notes.length === 0
          ? <div className="flex flex-col items-center gap-3 py-12 text-white/15 text-xs text-center"><Mic2 className="w-8 h-8" /><p>Press Start to begin transcription</p><p className="text-[10px]">Chrome / Edge only</p></div>
          : notes.map((n) => (
            <div key={n.id} className="leading-relaxed">
              <span className="text-primary/35 text-[10px] mr-2">{n.timestamp.toLocaleTimeString()}</span>
              <span className="text-white/70">{n.text}</span>
            </div>
          ))}
      </div>
    </div>
  );
}

function AiPanel({ aiHistory, aiMessage, onMessageChange, onSend, isPending, voiceState,
  onStartVoice, onStopVoice, onStopSpeaking, chatScrollRef, activeTranscript }: {
  aiHistory: { role: 'user' | 'assistant'; text: string }[]; aiMessage: string;
  onMessageChange: (v: string) => void; onSend: () => void; isPending: boolean;
  voiceState: VoiceAIState; onStartVoice: () => void; onStopVoice: () => void;
  onStopSpeaking: () => void; chatScrollRef: React.RefObject<HTMLDivElement | null>; activeTranscript: string;
}) {
  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PanelHeader title="AI Assistant"><span className="text-[10px] text-white/20">Say "Wake AI"</span></PanelHeader>
      {voiceState !== 'idle' && (
        <div className="px-4 py-3 border-b border-white/8 flex items-center gap-3 bg-primary/5 shrink-0">
          <div className="glowing-orb w-8 h-8" style={{ animationDuration: voiceState === 'speaking' ? '0.7s' : '1.4s' }} />
          <div className="flex-1">
            <p className="text-xs font-bold text-primary">{voiceState === 'listening' ? 'Listening…' : voiceState === 'processing' ? 'Thinking…' : 'Speaking…'}</p>
            {voiceState === 'listening' && activeTranscript && <p className="text-[10px] text-white/35 truncate">{activeTranscript}</p>}
          </div>
          <button onClick={onStopSpeaking} className="text-white/25 hover:text-white"><X className="w-4 h-4" /></button>
        </div>
      )}
      <div ref={chatScrollRef} className="flex-1 overflow-y-auto p-4 space-y-3">
        {aiHistory.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-10 text-white/15 text-xs text-center"><Sparkles className="w-6 h-6" /><p>Ask anything about the meeting.</p></div>
        )}
        {aiHistory.map((msg, i) => (
          <div key={i} className={`text-sm rounded-xl px-4 py-3 leading-relaxed ${msg.role === 'user' ? 'bg-white/8 text-white ml-4' : 'bg-primary/8 border border-primary/15 text-white/85 mr-4'}`}>
            {msg.text}
          </div>
        ))}
        {isPending && <div className="flex gap-1.5 px-2">{[0,150,300].map((d) => <div key={d} className="w-2 h-2 rounded-full bg-primary animate-bounce" style={{ animationDelay: `${d}ms` }} />)}</div>}
      </div>
      <div className="p-4 border-t border-white/8 shrink-0 space-y-2">
        <div className="flex gap-2">
          <input value={aiMessage} onChange={(e) => onMessageChange(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && onSend()}
            placeholder="Type or say 'Wake AI'…" data-testid="input-ai"
            className="flex-1 bg-white/5 border border-white/8 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/20 focus:outline-none focus:ring-2 focus:ring-primary/30 transition-all" />
          <button onClick={onSend} disabled={isPending || !aiMessage.trim()} data-testid="btn-send-ai"
            className="w-10 h-10 rounded-xl flex items-center justify-center bg-primary hover:bg-primary/80 text-white disabled:opacity-40 transition-all shrink-0 shadow-lg shadow-primary/15">
            <Send className="w-4 h-4" />
          </button>
        </div>
        <button onMouseDown={onStartVoice} onMouseUp={onStopVoice} onTouchStart={onStartVoice} onTouchEnd={onStopVoice}
          className={`w-full py-2.5 rounded-xl text-xs font-semibold border transition-all ${voiceState === 'listening' ? 'bg-primary/20 border-primary text-primary animate-pulse' : 'bg-white/4 border-white/8 text-white/30 hover:text-white/60 hover:bg-white/8'}`}>
          {voiceState === 'listening' ? 'Release to send…' : 'Hold to speak'}
        </button>
      </div>
    </div>
  );
}

function SummaryPanel({ transcript, summaryMode, onModeChange, summaryResult, isPending, onSummarize, copied, onCopy }: {
  transcript: string; summaryMode: 'standard' | 'book'; onModeChange: (m: 'standard' | 'book') => void;
  summaryResult: string; isPending: boolean; onSummarize: () => void; copied: boolean; onCopy: () => void;
}) {
  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PanelHeader title="Meeting Summary" />
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <div className="flex bg-white/4 p-0.5 rounded-xl border border-white/8">
          {(['standard','book'] as const).map((m) => (
            <button key={m} onClick={() => onModeChange(m)}
              className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-all ${summaryMode === m ? 'bg-primary text-white shadow-lg' : 'text-white/35 hover:text-white/60'}`}>
              {m === 'standard' ? 'Standard' : 'Book Mode'}
            </button>
          ))}
        </div>
        <button onClick={onSummarize} disabled={isPending || transcript.length < 10}
          className="w-full py-3 rounded-xl text-sm font-semibold bg-primary/12 border border-primary/25 text-primary hover:bg-primary/20 disabled:opacity-40 disabled:cursor-not-allowed transition-all">
          {isPending ? 'Generating…' : `Generate ${summaryMode === 'book' ? 'Book ' : ''}Summary`}
        </button>
        {!summaryResult && !isPending && transcript.length < 10 && (
          <p className="text-xs text-white/20 text-center">Start transcription in Notes first.</p>
        )}
        {summaryResult && (
          <div className="relative bg-white/4 rounded-xl border border-white/8 p-4">
            <button onClick={onCopy} className="absolute top-3 right-3 flex items-center gap-1 text-[10px] text-white/25 hover:text-white transition-colors">
              <Copy className="w-3 h-3" />{copied ? 'Copied!' : 'Copy'}
            </button>
            <div className="text-xs text-white/65 leading-relaxed space-y-2 pr-12">
              {summaryResult.split('\n').filter(Boolean).map((line, i) => (
                <p key={i} className={line.startsWith('#') ? 'font-bold text-white text-sm pt-2' : ''}>{line.replace(/^#+\s*/, '')}</p>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
