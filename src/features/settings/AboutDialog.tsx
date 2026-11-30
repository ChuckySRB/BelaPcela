import { version } from '../../../package.json';
import { Code2 } from 'lucide-react';
import { Modal } from '../../components/Modal';

export function AboutDialog({ onClose, onSettings, onBackup }: { onClose: () => void; onSettings: () => void; onBackup: () => void }) {
  return <Modal title="О нама" onClose={onClose}>
    <span className="phase-pill">ВЕРЗИЈА {version}</span>
    <p className="dialog-intro">Бела Пчела повезује имена, фотографије и породичне приче у стабло које можете да сачувате за следећу генерацију.</p>
    <h3>Ваша збирка остаје код вас</h3>
    <p>Подаци се чувају локално у вашем прегледачу. Аутор нема приступ вашој збирци и не користи ваше породичне податке. Други уређај или прегледач има своју збирку.</p>
    <p>Ви сте одговорни за чување података. Ако обришете податке сајта, можете изгубити стабло. Сачувајте потпуну ZIP копију на другом месту како бисте могли да вратите и записе и фотографије.</p>
    <h3>Тастатура</h3><dl className="shortcut-list"><div><dt>Ctrl / ⌘ K</dt><dd>Пронађи или додај особу</dd></div><div><dt>Ctrl / ⌘ Z</dt><dd>Поништи последњу сачувану измену</dd></div><div><dt>Ctrl / ⌘ Shift Z</dt><dd>Понови измену</dd></div><div><dt>Home</dt><dd>Врати приказ на централну особу</dd></div><div><dt>F</dt><dd>Фокусирај изабрану особу у стаблу</dd></div><div><dt>Escape</dt><dd>Затвори дијалог или инспектор</dd></div></dl>
    <div className="editor-actions"><button className="button" onClick={onSettings}>Отвори подешавања</button><button className="button button--primary" onClick={onBackup}>Резервна копија и увоз</button></div>
    <footer className="about-credits"><a href="https://github.com/ChuckySRB/BelaPcela" target="_blank" rel="noopener noreferrer"><Code2 size={17} aria-hidden="true" /> Отворени код на GitHub-у</a><span>© 2026 <a href="https://github.com/ChuckySRB" target="_blank" rel="noopener noreferrer">ChuckySRB</a></span></footer>
  </Modal>;
}
