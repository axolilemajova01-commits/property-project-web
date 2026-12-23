export { addDays, amenities, categories, localDate, type Stay } from './shared'

export function money(amount: number) {
  return 'R ' + amount.toLocaleString('en-ZA').replace(/\s/g, ' ')
}
export function dateLabel(value: string) {
  return value
    ? new Date(value + 'T12:00:00').toLocaleDateString('en-ZA', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : 'Choose date'
}
