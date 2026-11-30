import { Code2 } from 'lucide-react';

export function ProjectCredits({ className }: { className: string }) {
  return <span className={className}><a aria-label="Код на GitHub-у" title="Код на GitHub-у" href="https://github.com/ChuckySRB/BelaPcela" target="_blank" rel="noopener noreferrer"><Code2 size={17} aria-hidden="true" /> <span className="code-label">Код на GitHub-у</span></a><span>© 2026 <a href="https://github.com/ChuckySRB" target="_blank" rel="noopener noreferrer">ChuckySRB</a></span></span>;
}
