import { useNavigate } from 'react-router-dom';
import { useApp } from '../lib/store';

interface ChapterSwitcherProps {
  basePath: string;
  subjectId: string;
  chapterId: string;
}

export function ChapterSwitcher({ basePath, subjectId, chapterId }: ChapterSwitcherProps) {
  const navigate = useNavigate();
  const { curriculum } = useApp();
  const currentSubject = curriculum?.subjects?.find((s) => s.id === subjectId);
  return (
    <div className="flex items-center gap-3 flex-wrap">
      <div className="select-wrap compact-select">
        <select
          value={subjectId}
          onChange={(e) => {
            const newSub = curriculum?.subjects?.find((s) => s.id === e.target.value);
            const firstCh = newSub?.chapters?.[0]?.id || 'real-numbers';
            navigate(`/${basePath}/${e.target.value}/${firstCh}`);
          }}
        >
          {curriculum?.subjects?.map((sub) => (
            <option key={sub.id} value={sub.id}>{sub.name}</option>
          ))}
        </select>
      </div>
      <div className="select-wrap compact-select">
        <select
          value={chapterId}
          onChange={(e) => navigate(`/${basePath}/${subjectId}/${e.target.value}`)}
        >
          {currentSubject?.chapters?.map((ch) => (
            <option key={ch.id} value={ch.id}>{ch.name}</option>
          ))}
        </select>
      </div>
    </div>
  );
}
