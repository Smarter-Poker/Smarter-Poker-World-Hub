import { AlertCircle, ArrowDownLeft, ArrowUpRight, RefreshCw, Wallet } from 'lucide-react';
import { toast } from '../../../stores/toastStore';
import { busEmit } from '../../../engine/EventBus';
import { getAccessToken } from '../../../lib/authUtils';
import { makeIdemKey } from './requests';

// processingEscrow lives in the page: a release still in flight must keep its
// buttons disabled when the host leaves this tab and comes back.
export default function FinancesTab({
  escrowTransactions, pendingEscrow, processingEscrow, setProcessingEscrow, fetchData, requestAction,
}) {
  const completedEscrow = escrowTransactions.filter(t => t.status === 'released' || t.status === 'refunded');
  const totalHeld = pendingEscrow.reduce((sum, t) => sum + (t.amount || 0), 0);

  async function handleReleaseEscrow(transaction) {
    setProcessingEscrow(transaction.id);
    // bug-hunt-zero/B-MGR-1: idempotency on a FINANCIAL operation.
    // A timeout-then-retry on a release that actually succeeded could
    // double-credit the player. processingEscrow already blocks local
    // re-entry; this defends against network-layer retries.
    const idemKey = makeIdemKey();
    try {
        const token = getAccessToken();
      const res = await fetch(`/api/commander/escrow/${transaction.id}/release`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'X-Idempotency-Key': idemKey,
        }
      });

      if (!res.ok) throw new Error(`Request Failed (${res.status})`);
      const data = await res.json();
      if (data.success) {
        busEmit.dataMutated('home-games');
        fetchData();
      } else {
        toast.error(data.error?.message || data.error || 'Failed To Release Escrow');
      }
    } catch (error) {
      console.warn('Release failed:', error);
      toast.error(error.message || 'Release Failed');
    } finally {
      setProcessingEscrow(null);
    }
  }

  async function handleRefundEscrow(transaction) {
    setProcessingEscrow(transaction.id);
    // bug-hunt-zero/B-MGR-2: idempotency on the matching financial op.
    // Parity with B-MGR-1. Same retry risk, same fix.
    const idemKey = makeIdemKey();
    try {
        const token = getAccessToken();
      const res = await fetch(`/api/commander/escrow/${transaction.id}/refund`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'X-Idempotency-Key': idemKey,
        },
        body: JSON.stringify({ reason: 'Host initiated refund' })
      });

      if (!res.ok) throw new Error(`Request Failed (${res.status})`);
      const data = await res.json();
      if (data.success) {
        busEmit.dataMutated('home-games');
        fetchData();
      } else {
        toast.error(data.error?.message || data.error || 'Failed To Refund Escrow');
      }
    } catch (error) {
      console.warn('Refund failed:', error);
      toast.error(error.message || 'Refund Failed');
    } finally {
      setProcessingEscrow(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Balance Overview */}
      <div className="cmd-panel p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-white">Escrow Balance</h3>
          <div className="flex items-center gap-2">
            <Wallet className="w-5 h-5 text-[#86DAFF]" />
            <span className="text-2xl font-bold text-[#86DAFF]">${totalHeld.toFixed(2)}</span>
          </div>
        </div>
        <p className="text-sm text-[#9FB3C8]">
          Funds Held In Escrow For Upcoming Games. Release After Games Are Completed.
        </p>
      </div>

      {/* Pending Transactions */}
      {pendingEscrow.length > 0 && (
        <div className="cmd-panel">
          <div className="p-4 border-b border-[#445E77]">
            <h3 className="font-semibold text-white">Pending Transactions ({pendingEscrow.length})</h3>
          </div>
          <div className="divide-y divide-[#445E77]">
            {pendingEscrow.map((transaction) => (
              <div key={transaction.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-[#22D3EE]/10 flex items-center justify-center">
                    <ArrowDownLeft className="w-5 h-5 text-[#22D3EE]" />
                  </div>
                  <div>
                    <p className="font-medium text-white">
                      {transaction.player_name || 'Player'} - Buy-In
                    </p>
                    <p className="text-sm text-[#9FB3C8]">
                      {new Date(transaction.created_at).toLocaleDateString()}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-white">${transaction.amount}</span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => requestAction({
                        eyebrow: 'Escrow Control',
                        title: `Release $${transaction.amount}?`,
                        message: `Release These Funds To ${transaction.player_name || 'The Player'}? The server will process this as an idempotent financial action.`,
                        confirmLabel: 'Release Funds',
                        destructive: false,
                        action: () => handleReleaseEscrow(transaction),
                      })}
                      disabled={processingEscrow === transaction.id}
                      className="px-3 py-1.5 bg-[#0C55C0] text-white text-sm font-medium rounded-lg hover:bg-[#1981EC] transition-colors disabled:opacity-50"
                    >
                      {processingEscrow === transaction.id ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        'Release'
                      )}
                    </button>
                    <button
                      onClick={() => requestAction({
                        eyebrow: 'Escrow Control',
                        title: `Refund $${transaction.amount}?`,
                        message: `Return These Funds To ${transaction.player_name || 'The Player'}? The server will process this as an idempotent financial action.`,
                        confirmLabel: 'Refund Funds',
                        destructive: true,
                        action: () => handleRefundEscrow(transaction),
                      })}
                      disabled={processingEscrow === transaction.id}
                      className="px-3 py-1.5 bg-[#EF4444] text-white text-sm font-medium rounded-lg hover:bg-[#DC2626] transition-colors disabled:opacity-50"
                    >
                      Refund
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Transaction History */}
      <div className="cmd-panel">
        <div className="p-4 border-b border-[#445E77]">
          <h3 className="font-semibold text-white">Transaction History</h3>
        </div>
        {completedEscrow.length === 0 && pendingEscrow.length === 0 ? (
          <div className="p-8 text-center">
            <Wallet className="w-12 h-12 text-[#8FA6BE] mx-auto mb-3" />
            <p className="text-[#9FB3C8]">No Transactions Yet</p>
            <p className="text-sm text-[#8FA6BE] mt-1">
              Player Buy-Ins Will Appear Here When Escrow Is Enabled
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#445E77]">
            {completedEscrow.map((transaction) => (
              <div key={transaction.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                    transaction.status === 'released'
                      ? 'bg-[#86DAFF]/10'
                      : 'bg-[#BDD0E2]/10'
                  }`}>
                    {transaction.status === 'released' ? (
                      <ArrowUpRight className="w-5 h-5 text-[#86DAFF]" />
                    ) : (
                      <ArrowDownLeft className="w-5 h-5 text-[#BDD0E2]" />
                    )}
                  </div>
                  <div>
                    <p className="font-medium text-white">
                      {transaction.player_name || 'Player'}
                    </p>
                    <p className="text-sm text-[#9FB3C8]">
                      {transaction.status === 'released' ? 'Released' : 'Refunded'} - {new Date(transaction.updated_at || transaction.created_at).toLocaleDateString()}
                    </p>
                  </div>
                </div>
                <span className={`font-semibold ${
                  transaction.status === 'released' ? 'text-[#86DAFF]' : 'text-[#BDD0E2]'
                }`}>
                  {transaction.status === 'released' ? '+' : '-'}${transaction.amount}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Info Note */}
      <div className="bg-[#22D3EE]/10 rounded-xl p-4 flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-[#22D3EE] flex-shrink-0 mt-0.5" />
        <div>
          <p className="font-medium text-[#22D3EE]">How Escrow Works</p>
          <p className="text-sm text-[#22D3EE]/80 mt-1">
            Players Deposit Buy-Ins Before The Game. After The Game Ends, Release Funds To Pay Winners Or Refund If A Player Couldn't Attend.
          </p>
        </div>
      </div>
    </div>
  );
}
