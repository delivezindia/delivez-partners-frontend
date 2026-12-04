import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';

const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong. Please try again.');
import { useAuth } from '../lib/auth-store';

/*
 * "Consent to providing personal information to Delivez India" (Digital Personal Data Protection Act, 2023).
 * Two mandatory consents (collection and use, sharing) and one optional (marketing). The record is kept by the
 * server (GET / PUT /local/me/consent). A signed-in customer is asked before checkout and lab bookings; the same
 * dialog opens from the account page to review the choices or change marketing.
 */
export type Consent = { version: string; collection: boolean; sharing: boolean; marketing: boolean; givenAt: string | null; complete: boolean };
const OPEN_EVENT = 'delivez:consent-open';
export const openConsentDialog = () => window.dispatchEvent(new CustomEvent(OPEN_EVENT));
const NEEDS_CONSENT = /^\/(cart|book-lab)\b/;

const CSS = `
.dzc-scrim{position:fixed;inset:0;background:rgba(0,0,0,.55);display:grid;place-items:center;padding:20px;z-index:4000;animation:dzc-fade .2s ease}
.dzc-dlg{position:relative;width:min(760px,100%);max-height:calc(100dvh - 40px);display:flex;flex-direction:column;background:#fff;color:#111;border-radius:14px;box-shadow:0 24px 70px rgba(0,0,0,.35);animation:dzc-rise .25s ease;font:16px/1.55 Inter,system-ui,sans-serif;text-align:left}
.dzc-top{display:flex;align-items:flex-start;gap:14px;padding:24px 28px 6px}
.dzc-top h2{flex:1;margin:0;font:800 24px/1.2 Inter,system-ui,sans-serif;color:#111;letter-spacing:0;text-transform:none}
.dzc-top h2 small{display:block;font-size:15px;font-weight:500;color:#5b5b5b;margin-top:8px}
.dzc-x{flex:none;width:40px;height:40px;border-radius:50%;border:0;background:#111;color:#fff;font-size:22px;line-height:1;cursor:pointer;display:grid;place-items:center}
.dzc-body{overflow-y:auto;padding:10px 28px 8px}
.dzc-all{display:flex;align-items:center;gap:12px;font-weight:800;font-size:18px;padding:14px 0 16px;border-bottom:1px solid #d6d6d6;margin-bottom:16px;cursor:pointer}
.dzc-sec{margin-bottom:20px}
.dzc-notice{height:132px;overflow-y:auto;border:1px solid #d6d6d6;background:#fafafa;border-radius:6px;padding:12px 16px;font-size:14.5px;color:#5b5b5b}
.dzc-notice h3{margin:0 0 2px;font:700 15px/1.4 Inter,system-ui,sans-serif;color:#111;letter-spacing:0;text-transform:none}
.dzc-notice ul{margin:6px 0 10px;padding-left:20px;list-style:disc}
.dzc-notice p{margin:6px 0}
.dzc-tag{display:inline-block;font-size:13px;font-weight:700;padding:2px 8px;border-radius:4px;margin:4px 0 8px}
.dzc-m{background:#fde7e9;color:#D40511}.dzc-o{background:#eef0f2;color:#5b5b5b}
.dzc-chk{display:flex;align-items:flex-start;gap:12px;margin-top:10px;font-size:16px;cursor:pointer;line-height:1.45}
.dzc-chk b{color:#D40511}
.dzc-dlg input[type=checkbox]{flex:none;appearance:none;-webkit-appearance:none;width:22px;height:22px;margin:1px 0 0;border:2px solid #8a8a8a;border-radius:4px;background:#fff;cursor:pointer;display:grid;place-items:center}
.dzc-dlg input[type=checkbox]:checked{background:#1a9e3f;border-color:#1a9e3f}
.dzc-dlg input[type=checkbox]:checked::after{content:"";width:6px;height:11px;border:solid #fff;border-width:0 3px 3px 0;transform:translateY(-1px) rotate(45deg)}
.dzc-all input[type=checkbox]:checked{background:#555;border-color:#555}
.dzc-foot{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:16px 28px 22px;border-top:1px solid #d6d6d6}
.dzc-hint{flex:1;font-size:14px;color:#5b5b5b;min-width:200px;margin:0}
.dzc-err{color:#D40511;font-weight:600}
.dzc-btn{font:700 16px Inter,system-ui,sans-serif;min-height:46px;padding:0 22px;border-radius:8px;border:0;cursor:pointer}
.dzc-pri{background:#FFCC00;color:#111}.dzc-pri:hover:not(:disabled){background:#f2b100}
.dzc-pri:disabled{background:#e6e6e6;color:#9a9a9a;cursor:not-allowed}
.dzc-lnk{background:none;color:#0b5cad;padding:0 14px}.dzc-lnk:hover{text-decoration:underline}
.dzc-dlg button:focus-visible,.dzc-dlg input:focus-visible,.dzc-notice:focus-visible{outline:3px solid #D40511;outline-offset:2px}
.dzc-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#111;color:#fff;padding:14px 20px;border-radius:10px;font:15px/1.4 Inter,system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.3);z-index:4100;max-width:calc(100% - 32px)}
@keyframes dzc-fade{from{opacity:0}}@keyframes dzc-rise{from{opacity:0;transform:translateY(14px)}}
@media (prefers-reduced-motion:reduce){.dzc-scrim,.dzc-dlg{animation:none}}
@media(max-width:600px){.dzc-scrim{padding:0;place-items:end stretch}.dzc-dlg{border-radius:16px 16px 0 0;max-height:94dvh}.dzc-top,.dzc-body,.dzc-foot{padding-left:18px;padding-right:18px}.dzc-top h2{font-size:20px}.dzc-foot .dzc-btn{flex:1}.dzc-hint{flex-basis:100%}}
`;

function Dialog({ initial, busy, error, onAgree, onDecline }: { initial: Consent; busy: boolean; error: string; onAgree: (marketing: boolean) => void; onDecline: () => void }) {
  const [c1, setC1] = useState(initial.collection);
  const [c2, setC2] = useState(initial.sharing);
  const [c3, setC3] = useState(initial.marketing);
  const dlg = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const allRef = useRef<HTMLInputElement>(null);
  const all = c1 && c2 && c3;
  useEffect(() => {
    if (allRef.current) allRef.current.indeterminate = !all && (c1 || c2 || c3);
  }, [all, c1, c2, c3]);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDecline();
      if (e.key !== 'Tab' || !dlg.current) return;
      const f = [...dlg.current.querySelectorAll<HTMLElement>('button:not(:disabled),input,[tabindex="0"]')];
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); previous?.focus?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const setAll = (v: boolean) => { setC1(v); setC2(v); setC3(v); };
  return (
    <div className="dzc-scrim" onMouseDown={(e) => e.target === e.currentTarget && onDecline()}>
      <div className="dzc-dlg" role="dialog" aria-modal="true" aria-labelledby="dzc-title" ref={dlg} data-consent-dialog>
        <div className="dzc-top">
          <h2 id="dzc-title">Consent to providing personal information to Delivez India<small>Please read and acknowledge the following</small></h2>
          <button type="button" className="dzc-x" aria-label="Close" onClick={onDecline} ref={close}>&times;</button>
        </div>
        <div className="dzc-body">
          <label className="dzc-all"><input type="checkbox" ref={allRef} checked={all} onChange={(e) => setAll(e.target.checked)} /> Agree to all</label>
          <div className="dzc-sec">
            <div className="dzc-notice" tabIndex={0} aria-label="Collection and use of personal information">
              <h3>Collection and Use of Personal Information</h3>
              <span className="dzc-tag dzc-m">Mandatory</span>
              <p>Delivez India Private Limited ("Delivez") collects the personal data below to provide pickup and delivery services, in line with the Digital Personal Data Protection Act, 2023.</p>
              <p><strong>What we collect:</strong></p>
              <ul>
                <li>Name, mobile number and email address</li>
                <li>Pickup and delivery addresses, and map location for those addresses</li>
                <li>Shipment details: contents description, weight, declared value and invoice</li>
                <li>Payment status and transaction reference (we do not store card numbers)</li>
                <li>Business KYC (GSTIN, PAN of the business) for Delivez Biz accounts</li>
                <li>Delivez Now: the items you order and, for medicines and lab tests, the prescription and patient details you provide</li>
              </ul>
              <p><strong>Why we use it:</strong> to book, pick up, deliver and track shipments; send OTPs and delivery updates; collect cash on delivery; handle returns, claims and support; issue invoices; prevent fraud; and meet legal requirements.</p>
              <p><strong>How long we keep it:</strong> only as long as needed for these purposes or as required by Indian tax and other laws, after which it is deleted.</p>
              <p><strong>Your rights:</strong> you can ask to access, correct or erase your data, withdraw consent, nominate a person to act for you, and raise a grievance. Withdrawing this consent may stop us from completing your bookings.</p>
              <p><strong>Grievance Officer:</strong> Delivez India Private Limited, 615, 8th Main, HBR Layout, Bangalore 560043. Email: privacy@delivez.com</p>
            </div>
            <label className="dzc-chk"><input type="checkbox" checked={c1} onChange={(e) => setC1(e.target.checked)} data-consent="collection" /> <span>I understand and agree to the explanation of collecting my personal information <b>*</b></span></label>
          </div>
          <div className="dzc-sec">
            <div className="dzc-notice" tabIndex={0} aria-label="Sharing of personal information">
              <h3>Sharing of Personal Information</h3>
              <span className="dzc-tag dzc-m">Mandatory</span>
              <p>To complete your delivery, Delivez shares only the details each party needs:</p>
              <ul>
                <li><strong>Delivez riders and operations agents</strong> (Delivez-managed, verified staff): name, mobile number and address for pickup and delivery</li>
                <li><strong>Merchants and partner stores</strong> on Delivez Now: order and delivery details for orders you place with them</li>
                <li><strong>Pharmacies and labs</strong> you order from: the prescription and patient details needed for that order</li>
                <li><strong>Payment gateways and banks:</strong> what is needed to process payments and refunds</li>
                <li><strong>Government authorities:</strong> when required by law</li>
              </ul>
              <p>Your data is stored and processed in India. Delivez does not sell your personal data.</p>
            </div>
            <label className="dzc-chk"><input type="checkbox" checked={c2} onChange={(e) => setC2(e.target.checked)} data-consent="sharing" /> <span>I agree to my personal information being shared as explained above <b>*</b></span></label>
          </div>
          <div className="dzc-sec">
            <div className="dzc-notice" tabIndex={0} aria-label="Marketing communication">
              <h3>Marketing and Offers</h3>
              <span className="dzc-tag dzc-o">Optional</span>
              <p>Offers, event invitations and service information provided by Delivez India Private Limited. Information will be sent to you via telephone, SMS, WhatsApp and email.</p>
              <p>You can opt out at any time from your account settings or by replying STOP. Saying no here does not affect your bookings.</p>
            </div>
            <label className="dzc-chk"><input type="checkbox" checked={c3} onChange={(e) => setC3(e.target.checked)} data-consent="marketing" /> <span>Offers, event invitations and service information provided by Delivez India. Information will be sent to you via telephone, SMS, WhatsApp and email.</span></label>
          </div>
        </div>
        <div className="dzc-foot">
          <p className={`dzc-hint ${error ? 'dzc-err' : ''}`} role={error ? 'alert' : undefined}>{error || <><b style={{ color: '#D40511' }}>*</b> Required to continue</>}</p>
          <button type="button" className="dzc-btn dzc-lnk" onClick={onDecline}>Cancel</button>
          <button type="button" className="dzc-btn dzc-pri" disabled={!(c1 && c2) || busy} onClick={() => onAgree(c3)} data-consent-agree>{busy ? 'Saving…' : 'I Agree and Consent'}</button>
        </div>
      </div>
    </div>
  );
}

/** Mounted once inside the router. */
export function ConsentHost() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const signedIn = useAuth((s) => !!s.accessToken);
  const [dialog, setDialog] = useState<{ required: boolean; initial: Consent } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const known = useRef<Consent | null>(null);
  const timer = useRef(0);
  const say = (m: string) => { setToast(m); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setToast(''), 4200); };

  useEffect(() => { if (!signedIn) known.current = null; }, [signedIn]);

  // Checkout and lab bookings need the mandatory consents first.
  useEffect(() => {
    if (!signedIn || !NEEDS_CONSENT.test(pathname) || known.current?.complete) return;
    let cancelled = false;
    api<Consent>('/local/me/consent').then((c) => { known.current = c; if (!cancelled && !c.complete) setDialog({ required: true, initial: c }); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [pathname, signedIn]);

  useEffect(() => {
    const open = () => {
      if (!useAuth.getState().accessToken) return say('Please sign in to see your consent preferences.');
      api<Consent>('/local/me/consent').then((c) => { known.current = c; setDialog({ required: false, initial: c }); }).catch((e) => say(errorText(e)));
    };
    window.addEventListener(OPEN_EVENT, open);
    return () => window.removeEventListener(OPEN_EVENT, open);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const agree = async (marketing: boolean) => {
    setBusy(true); setError('');
    try {
      known.current = await api<Consent>('/local/me/consent', { method: 'PUT', body: { collection: true, sharing: true, marketing } });
      setDialog(null);
      say(marketing ? 'Thank you. Your consent is saved — including offers.' : 'Thank you. Your consent is saved. Marketing messages are off.');
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const decline = () => {
    const required = dialog?.required;
    setDialog(null); setError('');
    if (required) { say('Consent not given, so the order was not started. You can review it any time from your account.'); navigate('/shops'); }
  };
  return (
    <>
      <style>{CSS}</style>
      {dialog && <Dialog initial={dialog.initial} busy={busy} error={error} onAgree={agree} onDecline={decline} />}
      {toast && <div className="dzc-toast" role="status">{toast}</div>}
    </>
  );
}
