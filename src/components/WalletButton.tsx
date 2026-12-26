import { ExternalLink, LogOut, Wallet, AlertTriangle } from 'lucide-react';
import type { WalletSession } from '../lib/freighter';
import { getAccountExplorerUrl, shortenAddress } from '../lib/explorer';

interface WalletButtonProps {
  session: WalletSession | null;
  connecting: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
}

export function WalletButton({ session, connecting, onConnect, onDisconnect }: WalletButtonProps) {
  if (!session) {
    return (
      <button
        type="button"
        onClick={onConnect}
        disabled={connecting}
        className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-sm transition-all duration-150 hover:bg-slate-800 active:scale-[0.98] disabled:cursor-wait disabled:opacity-60"
      >
        <Wallet className="h-3.5 w-3.5" />
        {connecting ? 'Connecting…' : 'Connect Freighter'}
      </button>
    );
  }

  return (
    <div className="flex items-center gap-2">
      {!session.isTestnet && (
        <span
          title="Please switch Freighter to Stellar Testnet"
          className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700"
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          Wrong Network ({session.network})
        </span>
      )}
      <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <span
          className={`h-2 w-2 rounded-full ${
            session.isTestnet ? 'bg-emerald-500 animate-soft-pulse' : 'bg-rose-500'
          }`}
        />
        <span className="font-mono text-xs font-medium text-slate-800">
          {shortenAddress(session.address)}
        </span>
        <a
          href={getAccountExplorerUrl(session.address)}
          target="_blank"
          rel="noreferrer"
          title="View account on Stellar Expert Testnet"
          className="text-slate-400 transition-colors hover:text-slate-700"
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
        <button
          type="button"
          onClick={onDisconnect}
          title="Disconnect wallet"
          className="cursor-pointer border-l border-slate-200 pl-2 text-slate-400 transition-colors hover:text-rose-600"
        >
          <LogOut className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
