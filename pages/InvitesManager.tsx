
import React, { useState, useEffect } from 'react';
import { collection, query, orderBy, onSnapshot, addDoc, setDoc, doc, updateDoc, deleteDoc, where } from 'firebase/firestore';
import { db, logActivity } from '../firebase';
import { useAuth } from '../App';
import { Invitation, UserRole } from '../types';
import { UserPlus, Mail, Shield, Trash2, Clock, UserCheck, X, Link2, Copy } from 'lucide-react';
import { makeInviteToken, buildInviteLink, INVITE_TTL_DAYS } from '../utils/inviteLink';
import { usePagedList } from '../utils/usePagedQuery';
import Pager from '../components/Pager';
import FloatingPanel from '../components/FloatingPanel';
import { isLeaderRole } from '../utils/roles';

const InvitesManager: React.FC = () => {
  const { user, effectiveRole } = useAuth();
  const [invites, setInvites] = useState<Invitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Form states
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>(UserRole.SALES_AGENT);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Link for email + password sign-up, shown once right after it's made.
  const [shownLink, setShownLink] = useState<{ email: string; url: string } | null>(null);
  const [linkBusyId, setLinkBusyId] = useState<string | null>(null);

  const isAdmin = effectiveRole === UserRole.ADMIN;
  const isHighRole = isLeaderRole(effectiveRole) || isAdmin;

  useEffect(() => {
    if (!user) return;
    const q = isAdmin 
      ? query(collection(db, 'invitations'), orderBy('timestamp', 'desc'))
      : query(collection(db, 'invitations'), where('invitedBy', '==', user.uid), orderBy('timestamp', 'desc'));

    const unsub = onSnapshot(q, (snap) => {
      setInvites(snap.docs.map(d => ({ id: d.id, ...d.data() } as Invitation)));
      setLoading(false);
    }, (err) => {
      console.error("InvitesManager Snapshot Error:", err);
      setLoading(false);
    });
    return unsub;
  }, [user, effectiveRole]);

  const invitesPage = usePagedList<Invitation>(invites, 10);

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || isSubmitting) return;

    if (!isAdmin && role !== UserRole.SALES_AGENT) {
      alert("عذراً، يمكنك دعوة موظفي مبيعات فقط.");
      return;
    }

    setIsSubmitting(true);
    try {
      const cleanEmail = email.toLowerCase().trim();
      const { token, tokenHash } = await makeInviteToken();
      // Mirror first: the invite link only works while allowed_users/<email> is active.
      await setDoc(doc(db, 'allowed_users', cleanEmail), {
        email: cleanEmail, role, isActive: true, invitedBy: user.uid, timestamp: Date.now()
      });
      const inviteRef = await addDoc(collection(db, 'invitations'), {
        email: cleanEmail,
        role,
        token: '', // the real token is never stored, only its hash
        tokenHash,
        tokenCreatedAt: Date.now(),
        status: 'pending',
        invitedBy: user.uid,
        invitedByName: user.name,
        timestamp: Date.now()
      });
      await logActivity(user.uid, user.name, `إضافة بريد موثوق للتسجيل (${role})`, "invitation", email);
      setIsModalOpen(false);
      setShownLink({ email: cleanEmail, url: buildInviteLink(inviteRef.id, token) });
      setEmail('');
      setRole(UserRole.SALES_AGENT);
    } catch (err) {
      console.error(err);
      alert("فشل إضافة البريد");
    } finally {
      setIsSubmitting(false);
    }
  };

  // A new link for a pending invite (the old one stops working). Needed for invites made
  // before links existed, an expired link, or a lost one.
  const handleNewLink = async (invite: Invitation) => {
    if (!user || linkBusyId) return;
    setLinkBusyId(invite.id);
    try {
      const { token, tokenHash } = await makeInviteToken();
      await updateDoc(doc(db, 'invitations', invite.id), { tokenHash, tokenCreatedAt: Date.now() });
      await logActivity(user.uid, user.name, 'إنشاء رابط دعوة بإيميل وباسوورد', 'invitation', invite.email);
      setShownLink({ email: invite.email, url: buildInviteLink(invite.id, token) });
    } catch (err) {
      console.error(err);
      alert('فشل إنشاء الرابط');
    } finally {
      setLinkBusyId(null);
    }
  };

  const copyLink = async () => {
    if (!shownLink) return;
    try { await navigator.clipboard.writeText(shownLink.url); alert('اتنسخ الرابط'); }
    catch { window.prompt('انسخ الرابط:', shownLink.url); }
  };

  if (!isHighRole) return <div className="text-center py-40 font-black">غير مصرح لك بدخول هذه الصفحة</div>;

  return (
    <div className="sg-page space-y-6 animate-fade-in">
      <header className="sgui-heading">
        <div>
          <h1>الدعوات وسجل الوصول</h1>
          <p>تحديد الإيميلات المسموح لها بإنشاء حسابات في النظام</p>
        </div>
        <button onClick={() => setIsModalOpen(true)} className="bg-primary-500 text-white px-8 py-4 rounded-3xl font-black text-xs uppercase shadow-xl hover:bg-primary-600 transition-all flex items-center gap-2">
          <UserPlus size={18} /> إضافة إيميل مسموح
        </button>
      </header>

      <div className="bg-white dark:bg-slate-900 rounded-[3rem] shadow-xl border border-slate-100 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right">
            <thead className="bg-slate-50 dark:bg-slate-800/50">
              <tr>
                <th className="px-8 py-5 text-[10px] font-black text-slate-400 uppercase tracking-widest">البريد الإلكتروني</th>
                <th className="px-8 py-5 text-[10px] font-black text-slate-400 uppercase tracking-widest">الرتبة الممنوحة</th>
                <th className="px-8 py-5 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">حالة الحساب</th>
                <th className="px-8 py-5 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">تمت الإضافة بواسطة</th>
                <th className="px-8 py-5 text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {invites.length === 0 ? (
                <tr><td colSpan={5} className="px-8 py-20 text-center text-slate-400 font-bold italic">لا توجد إيميلات مسجلة حالياً</td></tr>
              ) : invitesPage.rows.map((invite) => (
                <tr key={invite.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-all">
                  <td className="px-8 py-6">
                    <p className="font-black text-sm text-slate-900 dark:text-white">{invite.email}</p>
                    <p className="text-[9px] font-bold text-slate-400 mt-1 uppercase flex items-center gap-1"><Clock size={10}/> {new Date(invite.timestamp).toLocaleDateString('ar-EG')}</p>
                  </td>
                  <td className="px-8 py-6">
                    <span className="text-[10px] font-black bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-3 py-1 rounded-full uppercase tracking-tighter">
                      {invite.role}
                    </span>
                  </td>
                  <td className="px-8 py-6 text-center">
                    <span className={`px-4 py-1.5 rounded-full text-[10px] font-black uppercase flex items-center justify-center gap-2 mx-auto w-fit ${invite.status === 'used' ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'}`}>
                      {invite.status === 'used' ? <><UserCheck size={12}/> مسجل بالفعل</> : 'ينتظر التسجيل'}
                    </span>
                  </td>
                  <td className="px-8 py-6 text-center text-xs text-slate-500 font-bold">{invite.invitedByName}</td>
                  <td className="px-8 py-6 text-center">
                    <div className="flex items-center justify-center gap-2">
                    {invite.status !== 'used' && (
                      <button
                        title="رابط دعوة للدخول بإيميل وباسوورد (لو الإيميل مش Google)"
                        disabled={linkBusyId === invite.id}
                        onClick={() => handleNewLink(invite)}
                        className="p-3 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-xl hover:bg-primary-500 hover:text-white transition-all"
                      ><Link2 size={16}/></button>
                    )}
                    <button onClick={async () => { 
                      if(confirm(`هل أنت متأكد من حذف البريد [${invite.email}] من قائمة الوصول؟`)) {
                        try {
                          await deleteDoc(doc(db, 'invitations', invite.id));
                          await deleteDoc(doc(db, 'allowed_users', String(invite.email || '').toLowerCase().trim())).catch(() => {});
                          alert("تم الحذف بنجاح");
                        } catch (error) {
                          console.error("Error deleting invite:", error);
                          alert("حدث خطأ أثناء الحذف");
                        }
                      }
                    }} className="p-3 bg-rose-50 text-rose-500 rounded-xl hover:bg-rose-500 hover:text-white transition-all"><Trash2 size={16}/></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager page={invitesPage.page} pageCount={invitesPage.pageCount} reachablePage={invitesPage.reachablePage} total={invitesPage.total} pageSize={invitesPage.pageSize} onPage={invitesPage.goToPage} noun="إيميل" />
      </div>

      <FloatingPanel 
        isOpen={isModalOpen} 
        onClose={() => setIsModalOpen(false)} 
        title="إضافة إيميل جديد"
        icon={<Mail className="text-primary-500" />}
      >
             <form onSubmit={handleSendInvite} className="space-y-6 pt-2">
               <div className="space-y-1.5">
                 <label className="text-[10px] font-black uppercase text-slate-400 mr-2 block text-right">البريد الإلكتروني المسموح له بالتسجيل</label>
                 <input 
                   required 
                   type="email"
                   className="w-full p-4 bg-slate-50 dark:bg-slate-800 rounded-2xl font-bold outline-none border border-transparent focus:border-primary-500/50 text-slate-900 dark:text-white" 
                   placeholder="example@academy.com" 
                   value={email} 
                   onChange={e => setEmail(e.target.value)} 
                 />
               </div>
               <div className="space-y-1.5">
                 <label className="text-[10px] font-black uppercase text-slate-400 mr-2 flex items-center gap-1 justify-end"><Shield size={12}/> تحديد الرتبة الوظيفية</label>
                 <select 
                   className="w-full p-4 bg-slate-50 dark:bg-slate-800 rounded-2xl font-bold outline-none border border-transparent focus:border-primary-500/50 text-slate-900 dark:text-white" 
                   value={role} 
                   onChange={e => setRole(e.target.value as UserRole)}
                 >
                   <option value={UserRole.SALES_AGENT}>Sales Agent (موظف مبيعات)</option>
                   {isAdmin && (
                     <>
                        <option value={UserRole.TEAM_LEADER}>Team Leader (رئيس فريق)</option>
                        <option value={UserRole.SUPERVISOR}>Supervisor (مشرف)</option>
                         <option value={UserRole.MANAGER}>Manager (مدير نظام)</option>
                        <option value={UserRole.ADMIN}>Administrator (أدمن كامل)</option>
                     </>
                   )}
                 </select>
               </div>
               <div className="p-5 bg-primary-50/50 dark:bg-primary-500/5 rounded-2xl border border-primary-100 dark:border-primary-500/10">
                 <p className="text-[10px] font-bold text-slate-500 leading-relaxed text-right">
                   لو الإيميل Google: الموظف يدخل بزرار Google على طول. لو مش Google: بعد الإضافة هيظهرلك رابط دعوة، ابعته للموظف على الواتساب، يفتحه ويعمل باسوورد ويدخل بالإيميل والباسوورد. الرابط يشتغل مرة واحدة ولمدة {INVITE_TTL_DAYS} أيام.
                 </p>
               </div>
               <button 
                 type="submit" 
                 disabled={isSubmitting}
                 className="w-full py-5 bg-primary-500 text-white rounded-3xl font-black shadow-xl hover:bg-primary-600 transition-all flex items-center justify-center gap-2 active:scale-[0.98]"
               >
                 {isSubmitting ? 'جاري الإضافة...' : 'إضافة للقائمة الموثوقة'}
               </button>
             </form>
      </FloatingPanel>

      <FloatingPanel
        isOpen={!!shownLink}
        onClose={() => setShownLink(null)}
        title="رابط الدعوة"
        icon={<Link2 className="text-primary-500" />}
      >
        {shownLink && (
          <div className="space-y-4 pt-2 text-right">
            <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
              ابعت الرابط ده لـ <span dir="ltr">{shownLink.email}</span> (واتساب مثلاً). يفتحه ويعمل باسوورد، وبعدها يدخل بالإيميل والباسوورد.
              الرابط يشتغل مرة واحدة ولمدة {INVITE_TTL_DAYS} أيام، وهيظهر هنا دلوقتي بس. لو ضاع اعمل رابط جديد من زرار الرابط في الجدول.
            </p>
            <input readOnly dir="ltr" value={shownLink.url} onFocus={(e) => e.currentTarget.select()}
              className="w-full p-4 bg-slate-50 dark:bg-slate-800 rounded-2xl text-xs font-mono text-slate-900 dark:text-white outline-none" />
            <div className="flex gap-2">
              <button type="button" onClick={copyLink} className="flex-1 py-4 bg-primary-500 text-white rounded-2xl font-black flex items-center justify-center gap-2 hover:bg-primary-600">
                <Copy size={16} /> نسخ الرابط
              </button>
              <a href={`https://wa.me/?text=${encodeURIComponent('رابط إنشاء حسابك في نظام المبيعات: ' + shownLink.url)}`} target="_blank" rel="noopener noreferrer"
                className="flex-1 py-4 bg-emerald-500 text-white rounded-2xl font-black flex items-center justify-center gap-2 hover:bg-emerald-600">
                إرسال واتساب
              </a>
            </div>
          </div>
        )}
      </FloatingPanel>
    </div>
  );
};

export default InvitesManager;
