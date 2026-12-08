import { useEffect, useState } from 'react';
import { UserRound } from 'lucide-react';
import api from '../services/api.js';

export default function CoachProfilePage() {
  const [profile, setProfile] = useState(null);
  const [skills, setSkills] = useState('');
  const [certifications, setCertifications] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const [profRes, credRes] = await Promise.all([
          api.get('/profile'),
          api.get('/profile/credentials'),
        ]);
        if (!active) return;
        setProfile(profRes.data.profile ?? profRes.data.user ?? null);
        setSkills((credRes.data.skills ?? []).join(', '));
        setCertifications((credRes.data.certifications ?? []).join(', '));
      } catch (err) {
        if (active) setError(err.response?.data?.error?.message ?? 'Could not load profile.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, []);

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await api.patch('/profile/credentials', {
        skills: skills.split(',').map((s) => s.trim()).filter(Boolean),
        certifications: certifications.split(',').map((s) => s.trim()).filter(Boolean),
      });
      setNotice('Skills and certifications saved to MySQL.');
    } catch (err) {
      setError(err.response?.data?.error?.message ?? 'Failed to update skills and certifications.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="section-content coach-section-content">
      <div className="section-heading">
        <span className="section-icon"><UserRound size={22} /></span>
        <div>
          <span className="page-eyebrow">RX CRICKET ACADEMY · COACH</span>
          <h1>My profile</h1>
          <p>Personal details, editable coaching skills, and certifications.</p>
        </div>
      </div>

      {error && <div className="login-error" role="alert" style={{ marginBottom: 16 }}>{error}</div>}
      {notice && (
        <div className="preview-alert" role="status" style={{ marginBottom: 16 }}>
          <span className="preview-light" />
          <span>{notice}</span>
        </div>
      )}

      <section className="coach-panel" style={{ padding: 24, maxWidth: 680 }}>
        {loading ? (
          <p style={{ color: '#6b8273' }}>Loading profile…</p>
        ) : (
          <form onSubmit={handleSave} style={{ display: 'grid', gap: 16 }}>
            {profile && (
              <div style={{ display: 'grid', gap: 6, paddingBottom: 12, borderBottom: '1px solid #edf2ee' }}>
                <div><strong>Name:</strong> {profile.displayName || 'Coach'}</div>
                <div><strong>Email:</strong> {profile.email}</div>
                {profile.phone && <div><strong>Phone:</strong> {profile.phone}</div>}
              </div>
            )}
            <div>
              <label htmlFor="coach-skills" style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>Skills (comma-separated)</label>
              <input
                id="coach-skills"
                value={skills}
                onChange={(e) => setSkills(e.target.value)}
                placeholder="Batting, Fielding, Spin Bowling"
                style={{ width: '100%', height: 42, padding: '0 12px', border: '1px solid #d4ded6', borderRadius: 8 }}
              />
            </div>
            <div>
              <label htmlFor="coach-certs" style={{ display: 'block', marginBottom: 6, fontWeight: 600 }}>Certifications (comma-separated)</label>
              <input
                id="coach-certs"
                value={certifications}
                onChange={(e) => setCertifications(e.target.value)}
                placeholder="BCCI Level 1, First Aid"
                style={{ width: '100%', height: 42, padding: '0 12px', border: '1px solid #d4ded6', borderRadius: 8 }}
              />
            </div>
            <button type="submit" className="admin-action" disabled={saving} style={{ width: 'fit-content' }}>
              {saving ? 'Saving…' : 'Save skills & certifications'}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
