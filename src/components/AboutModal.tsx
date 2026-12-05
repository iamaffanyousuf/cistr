import {
  Check,
  Code2,
  Coffee,
  Copy,
  Download,
  ExternalLink,
  HardDrive,
  QrCode,
  ShieldCheck,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';

const UPI_ID = 'youee@upi';
const UPI_PAY_URL = `upi://pay?pa=${encodeURIComponent(UPI_ID)}&pn=${encodeURIComponent('Affan Yousuf')}&cu=INR`;
const UPI_QR_SRC = '/assets/aistudio/41005960-fe27-463e-a9e6-3ddb735aa2b7_efbd07b7.jpg';

interface ProjectItem {
  name: string;
  subtitle: string;
  url?: string;
  badge?: string;
}

const OTHER_PROJECTS: ProjectItem[] = [
  {
    name: 'openCanvas',
    subtitle: 'Collaborative visual canvas',
    url: 'https://opencanvas-web.onrender.com/',
  },
  {
    name: 'Crossly',
    subtitle: 'Word & puzzle game',
    url: 'https://crosslygame.vercel.app/',
  },
  {
    name: '2 Million',
    subtitle: 'Interactive web experience',
    url: 'https://2million.vercel.app/',
  },
  {
    name: 'ChestXRay Analyzer AI',
    subtitle: 'Chest X-Ray Disease Classification AI',
    url: 'https://iamaffanyousuf-chest-xray-analyzer.hf.space/'
  },
  {
    name: 'piLynk',
    subtitle: 'Developer utility',
    url: 'https://play.google.com/store/apps/details?id=com.iamaffanyousuf.pilynk&pcampaignid=web_share',
  },
];

interface AboutModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({ isOpen, onClose }) => {
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [qrExpanded, setQrExpanded] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) {
      setQrExpanded(false);
      setCopiedUpi(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCopyUpi = () => {
    navigator.clipboard?.writeText(UPI_ID).catch(() => {});
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 1800);
  };

  const handleDownloadQr = async () => {
    try {
      const res = await fetch(UPI_QR_SRC);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'youee-upi-qr.jpg';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      const a = document.createElement('a');
      a.href = UPI_QR_SRC;
      a.download = 'youee-upi-qr.jpg';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="About cistr"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-2xl bg-[#262421] border border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[88dvh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/8 shrink-0">
          <div className="flex items-center gap-3">
            <img
              src="/icon.png"
              alt="cistr"
              className="w-9 h-9 rounded-xl object-cover shrink-0"
            />
            <div>
              <h2 className="text-base font-semibold text-[#f3f0ea]">About cistr</h2>
              <p className="text-xs text-[#9c968e] mt-0.5">
                Free forever · 100% offline chess review &amp; analysis
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#9c968e] hover:text-white hover:bg-white/6 transition-colors"
            aria-label="Close about dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 space-y-5 overflow-y-auto no-scrollbar">
          {/* App Highlights */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9c968e]">
              About the App
            </h3>
            <div className="rounded-xl bg-[#1e1c1a] border border-white/8 p-3.5 space-y-2.5 text-xs text-[#c8c3bb] leading-relaxed">
              <div className="flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-[#81b64c] shrink-0 mt-0.5" />
                <p>
                  <strong className="text-[#f3f0ea] font-medium">Free forever &amp; ever.</strong>{' '}
                  Full Stockfish game review, engine lines, board editor, and opening book with zero subscriptions or paywalls.
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <WifiOff className="w-4 h-4 text-[#81b64c] shrink-0 mt-0.5" />
                <p>
                  <strong className="text-[#f3f0ea] font-medium">Completely offline.</strong>{' '}
                  Does not require internet to run — Stockfish engine evaluation executes directly on your device.
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <HardDrive className="w-4 h-4 text-[#81b64c] shrink-0 mt-0.5" />
                <p>
                  <strong className="text-[#f3f0ea] font-medium">Device-first privacy.</strong>{' '}
                  All settings, recent analyses, and saved games are stored locally on your device.
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#81b64c] shrink-0 mt-0.5" />
                <p>
                  <strong className="text-[#f3f0ea] font-medium">Easy cross-device backup.</strong>{' '}
                  Export a backup file (<span className="font-mono text-[#edeae4]">.json</span>) or generate a simple sync code in Settings to restore your data on another device anytime.
                </p>
              </div>
            </div>
          </section>

          {/* Developer & Other Projects */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9c968e]">
                Developer &amp; Projects
              </h3>
              <a
                href="https://github.com/iamaffanyousuf"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1e1c1a] hover:bg-[#312e2b] border border-white/10 text-xs font-medium text-[#edeae4] transition-colors"
              >
                <Code2 className="w-3.5 h-3.5 text-[#81b64c]" />
                <span>github.com/iamaffanyousuf</span>
                <ExternalLink className="w-3 h-3 text-[#8d877f]" />
              </a>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {OTHER_PROJECTS.map((proj) => {
                const inner = (
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="block text-xs font-semibold text-[#f3f0ea] truncate">
                        {proj.name}
                      </span>
                      <span className="block text-[11px] text-[#9c968e] mt-0.5 truncate">
                        {proj.subtitle}
                      </span>
                    </div>
                    {proj.url ? (
                      <ExternalLink className="w-3.5 h-3.5 text-[#8d877f] shrink-0 mt-0.5" />
                    ) : proj.badge ? (
                      <span className="px-1.5 py-0.5 rounded bg-[#312e2b] text-[10px] font-medium text-[#c8c3bb] shrink-0">
                        {proj.badge}
                      </span>
                    ) : null}
                  </div>
                );

                if (proj.url) {
                  return (
                    <a
                      key={proj.name}
                      href={proj.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-xl bg-[#1e1c1a] hover:bg-[#2c2926] border border-white/8 hover:border-white/15 p-3 transition-colors block"
                    >
                      {inner}
                    </a>
                  );
                }

                return (
                  <div
                    key={proj.name}
                    className="rounded-xl bg-[#1e1c1a] border border-white/8 p-3"
                  >
                    {inner}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Buy Me A Coffee / UPI */}
          <section className="rounded-xl bg-[#1e1c1a] border border-amber-500/25 p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                  <Coffee className="w-4 h-4 text-amber-400" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#f3f0ea]">Buy Me a Coffee</h3>
                  <p className="text-xs text-[#9c968e] mt-0.5">
                    Support independent offline tools directly via UPI
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#262421] border border-white/8 px-3 py-2">
              <div className="text-xs">
                <span className="text-[#8d877f] mr-1.5">UPI ID:</span>
                <span className="font-mono font-semibold text-[#f3f0ea] select-all">
                  {UPI_ID}
                </span>
              </div>
              <button
                type="button"
                onClick={handleCopyUpi}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#81b64c] hover:text-[#9bd064] transition-colors"
              >
                {copiedUpi ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedUpi ? 'Copied' : 'Copy UPI'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={UPI_PAY_URL}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#81b64c] hover:bg-[#91c45c] text-xs font-semibold text-[#181614] transition-colors"
              >
                <Coffee className="w-3.5 h-3.5" />
                Pay via UPI
              </a>

              <button
                type="button"
                onClick={() => setQrExpanded((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2d2a27] hover:bg-[#383430] border border-white/10 text-xs font-medium text-[#edeae4] transition-colors"
              >
                <QrCode className="w-3.5 h-3.5 text-amber-400" />
                {qrExpanded ? 'Hide QR' : 'Open QR'}
              </button>

              <button
                type="button"
                onClick={handleDownloadQr}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2d2a27] hover:bg-[#383430] border border-white/10 text-xs font-medium text-[#edeae4] transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-[#81b64c]" />
                Download QR
              </button>
            </div>

            {qrExpanded && (
              <div className="pt-2 flex flex-col items-center gap-2">
                <div className="p-2.5 rounded-xl bg-white shadow-lg">
                  <img
                    src={UPI_QR_SRC}
                    alt={`UPI QR code for ${UPI_ID}`}
                    className="w-52 h-52 sm:w-60 sm:h-60 object-contain rounded-md"
                  />
                </div>
                <span className="text-[11px] font-mono text-[#9c968e]">
                  Scan with any UPI app · {UPI_ID}
                </span>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
