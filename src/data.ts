import { type Stay } from './shared'

export { addDays, amenities, categories, localDate, type Stay } from './shared'

/** Local copy of the seeded property. The Property and Admin workspaces still keep inventory in the browser. */
export const stays: Stay[] = [
  {
    name: 'The Olive Guesthouse',
    city: 'Pretoria',
    image: '/photos/olive.jpg',
    type: 'Guesthouse',
    rate: 950,
    score: '4.9',
    text: 'A quiet guesthouse with generous rooms and a leafy courtyard.',
    features: ['Parking', 'Kitchen', 'Backup power'],
    capacity: 2,
    rooms: 4,
    latitude: -25.7487,
    longitude: 28.238,
    categories: ['Basic', 'Comfort', 'Premium'],
  },
]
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
