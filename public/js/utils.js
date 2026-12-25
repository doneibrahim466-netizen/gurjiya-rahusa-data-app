import { state } from './state.js';
import { icons } from './icons.js';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatNaira(amount) {
  const num = Number(amount || 0);
  return '₦' + num.toLocaleString('en-NG', {
    minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
    maximumFractionDigits: 2
  });
}

export function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('en-NG', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function toast(message, kind = 'info', duration = 3800) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s';
    setTimeout(() => el.remove(), 220);
  }, duration);
}

export function closeModal() {
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
}

export function openModal({ title, bodyHtml, onMount }) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `
    <div class="modal-backdrop" id="active-modal-bg">
      <div class="modal-dialog" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
        <div class="modal-head no-print">
          <h3>${escapeHtml(title)}</h3>
          <button type="button" class="icon-btn" id="modal-close-btn" aria-label="Close">${icons.x}</button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
      </div>
    </div>
  `;
  root.querySelector('#modal-close-btn').addEventListener('click', closeModal);
  root.querySelector('#active-modal-bg').addEventListener('click', (e) => {
    if (e.target.id === 'active-modal-bg') closeModal();
  });
  if (onMount) onMount(root.querySelector('.modal-dialog'));
}

export function copyText(text, label = 'Copied to clipboard') {
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(() => toast(label, 'success')).catch(() => toast('Copy failed', 'error'));
  } else {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    toast(label, 'success');
  }
}

export function whatsappUrl(customMessage = 'Hello Gurjiya Rahusa Data App Support, I need assistance.') {
  const phone = String(state.settings.support_whatsapp || '2348000000000').replace(/\D/g, '');
  return `https://wa.me/${phone}?text=${encodeURIComponent(customMessage)}`;
}

const PREFIXES = {
  MTN: ['07025', '07026', '0703', '0704', '0706', '0707', '0803', '0806', '0810', '0813', '0814', '0816', '0903', '0906', '0913', '0916'],
  AIRTEL: ['0701', '0708', '0802', '0808', '0812', '0901', '0902', '0904', '0907', '0911', '0912'],
  GLO: ['0705', '0805', '0807', '0811', '0815', '0905', '0915'],
  '9MOBILE': ['0809', '0817', '0818', '0908', '0909']
};

export function detectNigerianNetwork(raw) {
  let s = String(raw || '').replace(/[\s\-()]/g, '');
  if (s.startsWith('+234')) s = '0' + s.slice(4);
  else if (s.startsWith('234') && s.length >= 13) s = '0' + s.slice(3);
  if (s.length < 4) return null;
  for (const [net, list] of Object.entries(PREFIXES)) {
    if (list.some((p) => s.startsWith(p))) return net;
  }
  return null;
}

export function showReceiptModal(tx) {
  const isCredit = ['funding', 'admin_credit', 'refund', 'referral_bonus'].includes(tx.type);
  openModal({
    title: 'Transaction Receipt',
    bodyHtml: `
      <div class="receipt-header">
        <img src="/icons/gra-mark.svg" alt="GRA" />
        <div class="fw-800" style="color:var(--green-900)">GURJIYA RAHUSA DATA APP</div>
        <div class="text-muted" style="font-size:0.8rem">Digital Transaction Receipt</div>
        <div class="mt-2"><span class="badge badge-${escapeHtml(tx.status)}">${escapeHtml(tx.status)}</span></div>
        <div class="fw-800 mono mt-2" style="font-size:1.7rem;color:var(--green-900)">${isCredit ? '+' : ''}${formatNaira(tx.amount)}</div>
      </div>
      <div class="summary-line"><span class="text-muted">Description</span><span class="fw-700">${escapeHtml(tx.title)}</span></div>
      ${tx.network ? `<div class="summary-line"><span class="text-muted">Network</span><span class="fw-700">${escapeHtml(tx.network)}</span></div>` : ''}
      ${tx.recipient ? `<div class="summary-line"><span class="text-muted">Phone Number</span><span class="fw-700 mono">${escapeHtml(tx.recipient)}</span></div>` : ''}
      <div class="summary-line"><span class="text-muted">Reference</span><span class="fw-700 mono" style="font-size:0.8rem">${escapeHtml(tx.reference)}</span></div>
      ${tx.provider_reference ? `<div class="summary-line"><span class="text-muted">Provider Ref</span><span class="mono" style="font-size:0.8rem">${escapeHtml(tx.provider_reference)}</span></div>` : ''}
      <div class="summary-line"><span class="text-muted">Date</span><span class="fw-600">${escapeHtml(formatDate(tx.created_at))}</span></div>
      ${tx.provider_message ? `<div class="summary-line"><span class="text-muted">Status Note</span><span style="font-size:0.82rem;max-width:60%;text-align:right">${escapeHtml(tx.provider_message)}</span></div>` : ''}
      <div class="flex gap-2 mt-4 no-print">
        <button class="btn btn-outline w-full" id="rcpt-copy">${icons.copy} Copy Ref</button>
        <button class="btn btn-primary w-full" id="rcpt-print">${icons.print} Print</button>
      </div>
    `,
    onMount(dialog) {
      dialog.querySelector('#rcpt-copy').addEventListener('click', () => copyText(tx.reference, 'Reference copied!'));
      dialog.querySelector('#rcpt-print').addEventListener('click', () => window.print());
    }
  });
}

export function renderTxRow(tx) {
  const isCredit = ['funding', 'admin_credit', 'refund', 'referral_bonus'].includes(tx.type);
  return `
    <div class="tx-row" data-tx-ref="${escapeHtml(tx.reference)}">
      <div class="tx-left">
        <div class="tx-icon ${isCredit ? 'credit' : 'debit'}">
          ${isCredit ? icons.arrowDown : tx.type === 'data' ? icons.wifi : icons.phone}
        </div>
        <div style="min-width:0">
          <div class="tx-title">${escapeHtml(tx.title)}</div>
          <div class="tx-sub">${tx.recipient ? `${escapeHtml(tx.recipient)} · ` : ''}${escapeHtml(formatDate(tx.created_at))}</div>
        </div>
      </div>
      <div class="tx-right">
        <div class="tx-amount ${isCredit ? 'credit' : ''}">${isCredit ? '+' : '-'}${formatNaira(tx.amount)}</div>
        <span class="badge badge-${escapeHtml(tx.status)}" style="margin-top:3px">${escapeHtml(tx.status)}</span>
      </div>
    </div>
  `;
}
