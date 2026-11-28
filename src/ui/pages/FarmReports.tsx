import { useState } from 'react';
import { changed, setMessage, useStore } from '../../store.ts';
import { cantMoveUp, moveUp, nextLevel } from '../../core/promote.ts';
import { href } from '../../router.ts';
import { dayShort } from '../../core/settings.ts';
import { LinkedText } from '../components.tsx';

// Your assistant GM makes the roster moves needed to move him up.
function MoveUpButton({ pid }: { pid: number }) {
  const league = useStore().league!;
  const p = league.players[pid];
  if (!p) return null;
  const to = nextLevel(p);
  const why = cantMoveUp(league, p);
  if (!to) return p.level === 'MLB' && p.orgId === league.userOrgId ? <div className="muted small" style={{ marginTop: 4 }}>Now in the majors</div> : null;
  const label = to === 'MLB' ? 'Call up' : `Promote to ${to}`;
  return (
    <div style={{ marginTop: 4 }}>
      <button className="btn btn-sm" disabled={!!why} title={why ?? `Your assistant GM makes any roster moves needed (sending down or designating the weakest player of the same type${to === 'MLB' ? ', opening a 40-man spot' : ''}) and moves him to ${to === 'MLB' ? 'the majors' : to}.`}
        onClick={() => { const r = moveUp(league, p); setMessage(r.text); changed(); }}>{label}</button>
      {why && <span className="muted small"> {why}</span>}
    </div>
  );
}

export default function FarmReports() {
  const { league } = useStore();
  const [idx, setIdx] = useState<number | null>(null);
  if (!league) return null;
  const reports = [...(league.farmReports ?? [])].reverse();
  const r = reports[idx ?? 0];
  return (
    <>
      <h1>Farm Reports</h1>
      <p className="muted small">Your farm director files a report every week of the season: players of the week, how the top prospects did, who's struggling, and who he thinks is ready to move up. Prospect rankings are his opinion, so a better evaluator gives better reports. <a href={href('farm')}>Farm System</a></p>
      {!r ? (
        <p className="muted">No reports yet. They start after the first week of the season (and need a farm director on staff).</p>
      ) : (
        <>
          <div className="form-row">
            Report:{' '}
            <select value={idx ?? 0} onChange={(e) => setIdx(Number(e.target.value))}>
              {reports.map((x, i) => <option key={i} value={i}>{dayShort(x.season, x.day)}, {x.season}</option>)}
            </select>{' '}
            <span className="muted small">from {r.by}</span>
          </div>
          {r.sections.map((sec) => (
            <div key={sec.title}>
              <h2>{sec.title}</h2>
              {sec.lines.map((l, i) => (
                <div key={i} className="news-item">
                  <LinkedText league={league} text={l.text} pids={l.pids} />
                  {sec.title === 'Ready for a promotion' && l.pids[0] !== undefined && <MoveUpButton pid={l.pids[0]} />}
                </div>
              ))}
            </div>
          ))}
        </>
      )}
    </>
  );
}
