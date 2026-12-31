// The factory team. The people come from the Rust-generated dataset (`people`).
import { ds } from './source'
import type { Person, PersonId } from './types'

const d = ds<{ people: Person[]; me: Person }>('people')

export const people: Person[] = d.people
export const me: Person = people[0]
export const person = (id: PersonId) => people.find((p) => p.id === id)!
