import { historicalExample } from '../domain/historicalExample';
import { DomainError } from '../domain/validation';
import { preflightImport } from './archiveTransfer';

export async function loadHistoricalExample() {
  let blob: Blob;
  try {
    const response = await fetch(import.meta.env.BASE_URL + 'examples/nemanjici.zip');
    if (!response.ok) throw new Error();
    blob = await response.blob();
  } catch {
    throw new DomainError('За прво отварање Немањића потребна је веза са сајтом. Проверите везу и покушајте поново.');
  }
  const plan = await preflightImport(new File([blob], 'nemanjici.zip'));
  if (plan.archive.id !== historicalExample.id) throw new DomainError('Преузета збирка не одговара изабраном стаблу.');
  return plan;
}
