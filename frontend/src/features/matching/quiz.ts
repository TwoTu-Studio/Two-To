export const questions = [
  {
    id: 'kind',
    title: '你更想和谁一起生活？',
    options: [
      ['cat', '猫咪', '只比较猫的品种'],
      ['dog', '狗狗', '只比较狗的品种'],
      ['either', '还没想好', '从猫和狗中一起找'],
    ],
  },
  {
    id: 'company',
    title: '回到家，你最期待什么？',
    options: [
      ['quiet', '各自自在', '它在不远处打盹，我看会儿书'],
      ['close', '安静地黏在一起', '它过来迎接我，喜欢待在身边'],
      ['play', '热热闹闹地玩', '一起做游戏，学点新花样'],
    ],
  },
  {
    id: 'time',
    title: '平常能留出多少时间陪它？',
    options: [
      ['regular', '每天有固定的时间', '能照顾起居，也能安排一段时间陪玩'],
      ['plenty', '每天能陪它好几次', '作息灵活，可以经常互动和训练'],
      ['unsure', '目前很难保证', '工作或出行时间不固定，还要协调'],
    ],
  },
  {
    id: 'walks',
    title: '你能安排日常户外活动吗？',
    options: [
      ['home', '更适合在家陪玩', '暂时没法每天带它出门'],
      ['walk', '能每天带它出门', '可以固定散步，也愿意安排户外游戏'],
      ['sport', '能一起充分运动', '每天有时间长距离散步、玩球或训练'],
    ],
  },
  {
    id: 'coat',
    title: '你愿意花多少精力梳毛？',
    options: [
      ['simple', '希望日常打理简单', '能日常梳毛、清理掉毛，尽量少做造型'],
      ['often', '愿意花时间细心打理', '能经常梳理长毛，也可以安排定期修剪'],
    ],
  },
  {
    id: 'home',
    title: '住处和家人都准备好了吗？',
    options: [
      ['yes', '已经确认', '住处允许，同住的人也都愿意'],
      ['pending', '还要商量', '需要再问房东或同住的人'],
      ['no', '暂时不能养', '住处不允许，或有人明确反对'],
    ],
  },
  {
    id: 'budget',
    title: '养宠开支安排好了吗？',
    options: [
      ['yes', '两部分都有安排', '日常用品有预算，也预留了应急费用'],
      ['pending', '只估过日常开支', '还要考虑临时就诊和寄养等支出'],
      ['no', '还没算过', '先想了解哪些开支需要长期承担'],
    ],
  },
  {
    id: 'backup',
    title: '出差或临时晚归时，谁能接手？',
    options: [
      ['yes', '有确定的照护人', '和家人、朋友或可靠的托管方约好了'],
      ['pending', '有想法，还没确认', '需要确认对方的时间和照护安排'],
      ['no', '暂时没有人', '还没找到可以接手的人选'],
    ],
  },
] as const

const voice = {
  id: 'voice',
  title: '你喜欢爱叫的猫咪吗？',
  options: [
    ['quiet', '希望家里安静一些', '偶尔叫几声就好'],
    ['fine', '不介意它来聊天', '喜欢听它回应我，也愿意陪它玩'],
  ],
} as const

export type Question = (typeof questions)[number] | typeof voice
export type Answers = Partial<{ [Q in Question as Q['id']]: Q['options'][number][0] }>

export function survey(answers: Answers): readonly Question[] {
  return questions.map((q) => (q.id === 'walks' && answers.kind === 'cat' ? voice : q))
}

export function answered(question: Question, answers: Answers) {
  return question.options.some(([id]) => answers[question.id] === id)
}
