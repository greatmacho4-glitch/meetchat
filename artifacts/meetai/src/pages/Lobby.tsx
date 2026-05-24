import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { Video, Mail, ArrowRight, LogIn } from "lucide-react";

const STORAGE_EMAIL_KEY = 'meetai_user_email';
const STORAGE_HOST_KEY = 'meetai_hosted_rooms';

export default function Lobby() {
  const [email, setEmail] = useState('');
  const [roomId, setRoomId] = useState('');
  const [step, setStep] = useState<'email' | 'join'>('email');
  const [savedEmail, setSavedEmail] = useState('');
  const [pastRooms, setPastRooms] = useState<string[]>([]);
  const [, setLocation] = useLocation();

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_EMAIL_KEY);
    if (stored) {
      setSavedEmail(stored);
      setEmail(stored);
      setStep('join');
    }
    const hosted = JSON.parse(localStorage.getItem(STORAGE_HOST_KEY) || '[]') as string[];
    setPastRooms(hosted.slice(-3).reverse());
  }, []);

  const saveEmail = () => {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed.includes('@')) return;
    localStorage.setItem(STORAGE_EMAIL_KEY, trimmed);
    setSavedEmail(trimmed);
    setStep('join');
  };

  const getHostedRooms = (): string[] =>
    JSON.parse(localStorage.getItem(STORAGE_HOST_KEY) || '[]');

  const saveHostedRoom = (id: string) => {
    const rooms = getHostedRooms();
    if (!rooms.includes(id)) {
      rooms.push(id);
      localStorage.setItem(STORAGE_HOST_KEY, JSON.stringify(rooms.slice(-10)));
    }
  };

  const handleCreateRoom = () => {
    const id = Math.random().toString(36).substring(2, 9).toUpperCase();
    saveHostedRoom(id);
    setLocation(`/room/${id}?host=true`);
  };

  const handleJoinRoom = (e: React.FormEvent, id?: string) => {
    e.preventDefault();
    const rid = (id ?? roomId).trim().toUpperCase();
    if (!rid) return;
    // Check if user is the host of this room
    const hostedRooms = getHostedRooms();
    const isHost = hostedRooms.includes(rid);
    setLocation(`/room/${rid}${isHost ? '?host=true' : ''}`);
  };

  const displayName = savedEmail.split('@')[0] || savedEmail;

  return (
    <div className="min-h-screen bg-[hsl(222,47%,7%)] flex flex-col items-center justify-center p-4">
      {/* Background glow */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(124,58,237,0.08) 0%, transparent 70%)' }}
        />
      </div>

      <div className="relative w-full max-w-sm space-y-6">
        {/* Logo */}
        <div className="text-center space-y-3">
          <div className="mx-auto w-16 h-16 rounded-2xl flex items-center justify-center"
            style={{ background: 'linear-gradient(135deg, hsl(252,80%,30%) 0%, hsl(222,47%,20%) 100%)' }}>
            <Video className="w-7 h-7 text-white" />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-white tracking-tight">MeetAI</h1>
            <p className="text-sm text-white/40 mt-1">Smart video conferencing with AI</p>
          </div>
        </div>

        {/* Card */}
        <div className="bg-white/5 border border-white/10 rounded-2xl p-6 space-y-5 backdrop-blur-sm">

          {step === 'email' ? (
            <>
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-white/40">
                  Your email address
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && saveEmail()}
                    placeholder="you@example.com"
                    autoFocus
                    data-testid="input-email"
                    className="w-full bg-white/5 border border-white/10 rounded-xl pl-10 pr-4 py-3 text-white placeholder:text-white/20 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary/50 transition-all"
                  />
                </div>
                <p className="text-[11px] text-white/25">
                  Your email name will appear as your display name in meetings.
                </p>
              </div>
              <button
                onClick={saveEmail}
                disabled={!email.includes('@')}
                data-testid="btn-continue"
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl font-semibold text-sm bg-primary hover:bg-primary/90 text-white transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Continue <ArrowRight className="w-4 h-4" />
              </button>
            </>
          ) : (
            <>
              {/* Welcome */}
              <div className="flex items-center gap-3 bg-white/5 rounded-xl p-3 border border-white/10">
                <div className="w-9 h-9 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
                  <span className="text-sm font-bold text-primary">{displayName[0]?.toUpperCase()}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-white truncate">{displayName}</p>
                  <p className="text-xs text-white/30 truncate">{savedEmail}</p>
                </div>
                <button
                  onClick={() => { setStep('email'); setSavedEmail(''); }}
                  className="text-[11px] text-white/30 hover:text-white/60 transition-colors"
                >
                  Change
                </button>
              </div>

              {/* Create room */}
              <button
                onClick={handleCreateRoom}
                data-testid="btn-create-room"
                className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl font-semibold text-sm transition-all text-white shadow-lg"
                style={{ background: 'linear-gradient(135deg, hsl(252,80%,55%) 0%, hsl(232,80%,55%) 100%)', boxShadow: '0 4px 24px rgba(124,58,237,0.3)' }}
              >
                <Video className="w-4 h-4" />
                Start a New Meeting
              </button>

              <div className="flex items-center gap-3">
                <div className="flex-1 h-px bg-white/10" />
                <span className="text-[11px] uppercase tracking-wider text-white/25">or join</span>
                <div className="flex-1 h-px bg-white/10" />
              </div>

              {/* Join room */}
              <form onSubmit={handleJoinRoom} className="space-y-3">
                <input
                  type="text"
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value.toUpperCase())}
                  placeholder="Enter room ID (e.g. AB3CDE7)"
                  data-testid="input-room-id"
                  className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder:text-white/20 text-sm font-mono tracking-widest text-center focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary/50 transition-all"
                />
                <button
                  type="submit"
                  disabled={roomId.trim().length < 3}
                  data-testid="btn-join-room"
                  className="w-full flex items-center justify-center gap-2 py-3 rounded-xl font-semibold text-sm bg-white/10 hover:bg-white/15 text-white border border-white/10 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <LogIn className="w-4 h-4" /> Join Meeting
                </button>
              </form>

              {/* Rejoin past rooms */}
              {pastRooms.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] uppercase tracking-wider text-white/25">Your rooms</p>
                  {pastRooms.map((rid) => (
                    <button
                      key={rid}
                      onClick={(e) => handleJoinRoom(e, rid)}
                      className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 transition-all group"
                    >
                      <span className="text-sm font-mono font-bold text-white/70 group-hover:text-white tracking-widest">
                        {rid}
                      </span>
                      <span className="text-[10px] text-primary/60 group-hover:text-primary transition-colors">
                        HOST — Rejoin
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        <p className="text-center text-[11px] text-white/20">
          WebRTC powered · No account required · Your data stays private
        </p>
      </div>
    </div>
  );
}
