import { type Stay } from '@ntlo/shared'

export { addDays, amenities, categories, localDate, type Stay } from '@ntlo/shared'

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
    distance: 4,
    categories: ['Basic', 'Comfort', 'Premium'],
  },
  {
    name: 'Thaba View Lodge',
    city: 'Polokwane',
    image: '/photos/thaba.jpg',
    type: 'Lodge',
    rate: 1250,
    score: '4.8',
    text: 'A relaxed lodge with spacious rooms and an outdoor pool.',
    features: ['Parking', 'Pets', 'Backup power'],
    capacity: 6,
    rooms: 6,
    distance: 9,
    categories: ['Comfort', 'Premium', 'Group'],
  },
  {
    name: 'Morningside Suites',
    city: 'Johannesburg',
    image: '/photos/morningside.jpg',
    type: 'Apartment',
    rate: 1100,
    score: '4.9',
    text: 'An easy city stay with a living area and a fully equipped kitchen.',
    features: ['Parking', 'Kitchen', 'Wheelchair accessibility'],
    capacity: 4,
    rooms: 5,
    distance: 6,
    categories: ['Comfort', 'Premium', 'Group'],
  },
  {
    name: 'Jacaranda House',
    city: 'Pretoria',
    image: '/photos/morningside.jpg',
    type: 'Guesthouse',
    rate: 950,
    score: '4.8',
    text: 'A peaceful city retreat with a private kitchen and room to unwind.',
    features: ['Parking', 'Kitchen', 'Backup power'],
    capacity: 2,
    rooms: 4,
    distance: 7,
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
