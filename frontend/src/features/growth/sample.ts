import type { Pet } from '@/features/pet/profile'
import type { Note } from './diary'

export const samplePet: Pet = { id: 0, petName: '奶糖', species: 'cat', arrivalDate: '2025-04-12' }
export const sampleDiary: Note[] = [
  {
    id: 4,
    petId: 0,
    eventDate: '2026-04-12',
    content: '又钻回了刚到家那天的纸箱。还是挺合身的，除了尾巴。',
  },
  {
    id: 3,
    petId: 0,
    eventDate: '2025-08-09',
    content: '第一次枕着我的手睡着了。胳膊麻了半个钟头，我没舍得动。',
  },
  { id: 2, petId: 0, eventDate: '2025-04-22', content: '我刚转身去拿水，你就自己低头吃上了。' },
  {
    id: 1,
    petId: 0,
    eventDate: '2025-04-12',
    content: '你躲进了纸箱。我坐了好久，你终于肯探头看我了。',
  },
]
