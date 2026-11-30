import { Code2 } from 'lucide-react';

export function ProjectCredits({ className }: { className: string }) {
  return <footer className={className}><a href="https://github.com/ChuckySRB/BelaPcela" target="_blank" rel="noopener noreferrer"><Code2 size={17} aria-hidden="true" /> Код на GitHub-у</a><span>© 2026 <a href="https://github.com/ChuckySRB" target="_blank" rel="noopener noreferrer">ChuckySRB</a></span></footer>;
}
