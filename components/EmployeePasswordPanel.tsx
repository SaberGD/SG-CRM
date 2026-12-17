import React, { useState } from 'react';
import { CheckCircle2, KeyRound } from 'lucide-react';
import { auth } from '../firebase';
import type { User } from '../types';
import FloatingPanel from './FloatingPanel';

interface Props {
  employee: User;
  onClose: () => void;
}

export default function EmployeePasswordPanel({ employee, onClose }: Props) {
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || done) return;
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password') || '');
    if (!password.trim() || password.length < 8 || password.length > 128) {
      return setError('الباسورد لازم يكون من 8 لـ 128 حرف.');
    }
    if (password !== form.get('confirmation')) return setError('الباسورد والتأكيد مش متطابقين.');
    if (!auth.currentUser) return setError('سجّل الدخول تاني وحاول مرة أخرى.');

    setSaving(true);
    setError('');
    try {
      const token = await auth.currentUser.getIdToken();
      const response = await fetch('https://us-central1-sg-crm-e3a38.cloudfunctions.net/changeEmployeePassword', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ uid: employee.uid, password }),
        redirect: 'error',
        signal: AbortSignal.timeout(35000),
      });
      const result = await response.json();
      if (response.ok && result.ok) setDone(true);
      else setError(result.error || 'تعذّر تغيير الباسورد.');
    } catch {
      setError('ماقدرناش نتأكد من نتيجة التغيير. راجع الاتصال وحاول تاني.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <FloatingPanel isOpen title="تغيير الباسورد" icon={<KeyRound size={20} />} width="max-w-md"
      onClose={() => { if (!saving) onClose(); }}>
      <div className="mb-6 break-words">
        <h3 className="font-bold">{employee.name}</h3>
        <bdi dir="ltr" className="text-sm text-slate-500">{employee.email}</bdi>
      </div>
      {done ? (
        <div className="grid gap-5">
          <p role="status" className="flex items-center gap-2 font-bold text-emerald-600">
            <CheckCircle2 size={20} /> تم تغيير الباسورد بنجاح.
          </p>
          <button type="button" className="sgui-button" onClick={onClose}>تم</button>
        </div>
      ) : (
        <form key={employee.uid} onSubmit={submit} className="grid gap-5">
          <label className="sgui-field">
            <span>الباسورد الجديد (من 8 لـ 128 حرف)</span>
            <input required autoFocus name="password" type="password" dir="ltr" autoComplete="new-password"
              minLength={8} maxLength={128} disabled={saving} />
          </label>
          <label className="sgui-field">
            <span>تأكيد الباسورد الجديد</span>
            <input required name="confirmation" type="password" dir="ltr" autoComplete="new-password"
              minLength={8} maxLength={128} disabled={saving} />
          </label>
          <p className="text-sm">بعد الحفظ، الموظف هيحتاج الباسورد الجديد عشان يدخل تاني. شاركه معاه بطريقة آمنة.</p>
          {error && <p role="alert" className="text-sm font-bold text-rose-600">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button className="sgui-button is-primary" disabled={saving} type="submit">
              {saving ? 'جاري الحفظ…' : 'حفظ الباسورد'}
            </button>
            <button className="sgui-button" disabled={saving} type="button" onClick={onClose}>إلغاء</button>
          </div>
        </form>
      )}
    </FloatingPanel>
  );
}
