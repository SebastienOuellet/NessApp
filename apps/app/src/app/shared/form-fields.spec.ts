import { TestBed } from '@angular/core/testing';
import type { FormDefinition } from '@nessapp/domain';
import { FormFields } from './form-fields';

const t = (fr: string, en: string) => ({ fr, en });
const definition: FormDefinition = {
  sections: [
    {
      id: 's',
      title: t('Santé', 'Health'),
      fields: [
        { id: 'a', type: 'yesno', required: true, label: t('Des allergies ?', 'Any allergies?') },
        { id: 'b', type: 'text', label: t('Lesquelles ?', 'Which ones?'), showIf: { field: 'a', equals: true } },
        { id: 'c', type: 'choices', label: t('Peau', 'Skin'), options: [{ id: 'x', label: t('Sèche', 'Dry') }, { id: 'y', label: t('Grasse', 'Oily') }] },
      ],
    },
  ],
};

it('rien de coché au départ, question conditionnelle, puis changement de langue sans perdre les réponses', async () => {
  const fixture = TestBed.createComponent(FormFields);
  fixture.componentRef.setInput('definition', definition);
  fixture.componentRef.setInput('locale', 'fr');
  await fixture.whenStable();
  const root: HTMLElement = fixture.nativeElement;
  const inputs = () => [...root.querySelectorAll('input')];
  expect(inputs().some((i) => i.checked)).toBe(false);
  expect(root.textContent).not.toContain('Lesquelles');

  inputs()[0]!.click();
  await fixture.whenStable();
  expect(root.textContent).toContain('Lesquelles');
  inputs().at(-1)!.click();
  fixture.componentRef.setInput('locale', 'en');
  await fixture.whenStable();
  expect(root.textContent).toContain('Which ones?');
  expect(fixture.componentInstance.answers()).toEqual({ a: true, c: ['y'] });
  expect(inputs().filter((i) => i.checked)).toHaveLength(2);
});
