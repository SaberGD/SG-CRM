import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { auth } from '../firebase';
import { callAcceptInvite } from '../utils/inviteLink';
import { KeyRound } from 'lucide-react';

const ROLE_LABELS: Record<string, string> = {
  sales_agent: 'موظف مبيعات',
  team_leader: 'رئيس فريق',
  supervisor: 'مشرف',
  manager: 'مدير',
  admin: 'أدمن',
};

// Opened from the one-time link a leader sends: #/invite?i=<inviteId>&t=<token>
const AcceptInvite: React.FC = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const inviteId = params.get('i') || '';
  const token = params.get('t') || '';

  const [checking, setChecking] = useState(true);
  const [invite, setInvite] = useState<{ email: string; role: string } | null>(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await callAcceptInvite({ action: 'peek', inviteId, token });
        if (cancelled) return;
        if (r.ok) setInvite(r.data);
        else setError(r.data?.error || 'رابط الدعوة غير صحيح.');
      } catch {
        if (!cancelled) setError('مش قادر أوصل للسيرفر. اتأكد من النت وجرّب تاني.');
      } finally {
        if (!cancelled) setChecking(false);
      }
    })();
    return () => { cancelled = true; };
  }, [inviteId, token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invite || submitting) return;
    setError('');
    if (password.length < 8) return setError('الباسوورد لازم يكون 8 حروف على الأقل.');
    if (password !== password2) return setError('الباسوورد والتأكيد مش زي بعض.');
    setSubmitting(true);
    try {
      const r = await callAcceptInvite({ action: 'accept', inviteId, token, name, password });
      if (!r.ok) {
        setError(r.data?.error || 'حصلت مشكلة. جرّب تاني.');
        return;
      }
      // Whoever was signed in on this browser before is not the invitee.
      if (auth.currentUser) await signOut(auth);
      await signInWithEmailAndPassword(auth, invite.email, password);
      navigate('/', { replace: true });
    } catch (err) {
      console.error(err);
      setError('الحساب اتعمل، بس الدخول التلقائي فشل. ادخل من صفحة الدخول بالإيميل والباسوورد.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="sg-crm-login" dir="rtl">
      <div className="sg-crm-login-card animate-fade-in">
        <img src="/saber-group-logo.png" alt="Saber Group" />
        <h1>إنشاء حسابك في نظام المبيعات</h1>

        {checking && <p>جاري التحقق من الدعوة...</p>}

        {!checking && invite && (
          <>
            <p>
              الدعوة لـ <b dir="ltr">{invite.email}</b> برتبة {ROLE_LABELS[invite.role] || invite.role}.
              اختار باسوورد عشان تدخل بيه بعد كده.
            </p>
            <form className="sg-crm-login-form" onSubmit={handleSubmit}>
              <label className="sgui-field">
                <span>اسمك</span>
                <input required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
              </label>
              <label className="sgui-field">
                <span>الباسوورد (8 حروف على الأقل)</span>
                <input required type="password" minLength={8} maxLength={128} dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
              </label>
              <label className="sgui-field">
                <span>اكتب الباسوورد تاني</span>
                <input required type="password" minLength={8} maxLength={128} dir="ltr" value={password2} onChange={(e) => setPassword2(e.target.value)} autoComplete="new-password" />
              </label>
              <button type="submit" disabled={submitting} className="sgui-button is-primary">
                <KeyRound size={18} aria-hidden="true" />
                {submitting ? 'جاري إنشاء الحساب...' : 'إنشاء الحساب والدخول'}
              </button>
            </form>
          </>
        )}

        {error && <div className="sg-crm-login-error" role="alert">{error}</div>}

        {!checking && !invite && (
          <div className="sg-crm-login-actions">
            <button type="button" className="sgui-button" onClick={() => navigate('/login')}>الذهاب لصفحة الدخول</button>
          </div>
        )}
      </div>
    </div>
  );
};

export default AcceptInvite;
