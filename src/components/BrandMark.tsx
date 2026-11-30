import light from '../assets/brand-light.png';
import dark from '../assets/brand-dark.png';
export function BrandMark() {
  return <span className="brand-mark" aria-hidden="true"><img src={light} alt="" /><img src={dark} alt="" /></span>;
}
