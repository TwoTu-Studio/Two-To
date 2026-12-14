// Portrait positions correspond to the six panels in breeds.jpg.
export const breeds = [
  {
    id: 'british',
    species: 'cat',
    name: '英国短毛猫',
    position: '0% 0%',
    trait: '通常比较安静，喜欢在附近观察你，也能享受自己的小角落。',
    care: '短毛很密，也会掉毛。喜欢待在附近，不一定愿意被抱。',
    ask: '它平时喜欢坐在人旁边，还是会主动跳到腿上？',
    source: 'https://cfa.org/breed/british-shorthair/',
  },
  {
    id: 'ragdoll',
    species: 'cat',
    name: '布偶猫',
    position: '50% 0%',
    trait: '性情往往温和，喜欢跟着人走，也享受一起玩耍的时间。',
    care: '需要规律梳理半长毛，留意容易打结的地方。',
    ask: '它喜欢怎样被抚摸？梳毛时会不会想躲开？',
    source: 'https://cfa.org/breed/ragdoll/',
  },
  {
    id: 'siamese',
    species: 'cat',
    name: '暹罗猫',
    position: '100% 0%',
    trait: '通常好动、爱回应人，喜欢参与家里的活动。',
    care: '可能频繁叫人，需要给它留出足够的互动时间。',
    ask: '平时什么时候会叫人？你不在家时它怎么消磨时间？',
    source: 'https://cfa.org/breed/siamese/',
  },
  {
    id: 'whippet',
    species: 'dog',
    name: '惠比特犬',
    position: '0% 100%',
    trait: '出门时喜欢跑动，回家后往往能安静地陪在身边。',
    care: '在家安静也需要户外活动。要考虑附近有没有合适的围合场地。',
    ask: '它平常怎么运动？散步时见到小动物会不会追过去？',
    source: 'https://www.akc.org/expert-advice/dog-breeds/whippet-right-for-you/',
  },
  {
    id: 'poodle',
    species: 'dog',
    name: '迷你贵宾犬',
    position: '50% 100%',
    trait: '喜欢和人一起学习，常常很投入寻物、接球等互动游戏。',
    care: '需要经常梳理和修剪卷毛，也需要运动和动脑的游戏。',
    ask: '它平常最喜欢学什么？能接受梳毛和修剪吗？',
    source: 'https://www.akc.org/expert-advice/dog-breeds/poodle-right-for-you/',
  },
  {
    id: 'labrador',
    species: 'dog',
    name: '拉布拉多寻回犬',
    position: '100% 100%',
    trait: '往往热情、爱玩，喜欢和人一起外出、捡球和运动。',
    care: '每天需要充足的活动，短毛也有明显的掉毛期。',
    ask: '平时一天活动多久？遇到雨天，照护人怎么陪它消耗精力？',
    source: 'https://www.akc.org/expert-advice/dog-breeds/labrador-retriever-right-for-you/',
  },
] as const
export type Breed = (typeof breeds)[number]

export function findBreed(id: string | null | undefined) {
  return breeds.find((b) => b.id === id)
}
