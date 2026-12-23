import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';

import { LanguageStore } from '../../core/i18n/language-store';
import { listFormat } from '../../core/i18n/intl-formats';
import { fractionText } from './waste-labels';

/**
 * The fractions of a day as the words of a sentence: "mixed, bio and sorted bags". Printed beside a translated text,
 * never as a parameter of one: a fraction this version does not know is a word of the service.
 *
 * Not pure: the result depends on the language, which is not an argument.
 */
@Pipe({ name: 'fractionList', pure: false })
export class FractionListPipe implements PipeTransform {
  private readonly transloco = inject(TranslocoService);
  private readonly locale = inject(LanguageStore).locale;

  transform(fractions: readonly string[] | undefined): string {
    const locale = this.locale();
    if (fractions === undefined) {
      return this.transloco.translate('waste.fractionsUnknown');
    }
    const words = fractions.map((fraction) => {
      const text = fractionText(fraction);
      return text.key === undefined ? text.literal : this.transloco.translate<string>(text.key);
    });
    return listFormat(locale).format(words);
  }
}
