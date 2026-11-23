import type { Source } from '../domain/model';

export function SourceCitation({ source }: { source: Source }) {
  return <div className="source-citation">
    <strong>{source.title || 'Извор'}</strong>
    {source.citation?.split('\n').map((line, index) => /^https?:\/\/[^\s]+$/i.test(line)
      ? <a key={index} href={line} target="_blank" rel="noreferrer">{line.split('/')[2]}</a>
      : <span key={index}>{line}</span>)}
  </div>;
}

