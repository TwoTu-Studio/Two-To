import { breeds, type Breed } from './breeds'
import { survey, type Answers } from './quiz'

// Weights order a small shortlist. They are not probabilities.
export function recommend(a: Answers) {
  const preparations: string[] = []
  if (a.home === 'no') preparations.push('先解决住处的养宠限制，取得同住人的同意。')
  if (a.home === 'pending') preparations.push('和房东、同住人确认能否养宠，以及允许的种类和体型。')
  if (a.budget !== 'yes')
    preparations.push(
      a.budget === 'no'
        ? '列出主食、用品、日常护理和临时就诊的预算。'
        : '把应急就诊和寄养支出也计入预算。',
    )
  if (a.backup !== 'yes')
    preparations.push(
      a.backup === 'no' ? '找到外出期间能接手的照护人。' : '和备用照护人确认时间、交接方式和费用。',
    )
  if (a.time === 'unsure') preparations.push('先安排好每天的喂食、清洁和陪伴时间。')
  if (a.kind === 'dog' && a.walks === 'home')
    preparations.push('你更想养狗，但暂时不能每天遛狗。先落实每天谁能带它出门。')

  // A single set of rules drives both ordering and the explanation shown in the report.
  const weights: Partial<Record<keyof Answers, Partial<Record<Breed['id'], number>>>> = {}
  if (a.company === 'quiet') weights.company = { british: 5, whippet: 4 }
  if (a.company === 'close') weights.company = { ragdoll: 5, poodle: 3, whippet: 2 }
  if (a.company === 'play') weights.company = { siamese: 4, labrador: 3, poodle: 3 }
  if (a.coat === 'simple') weights.coat = { british: 2, whippet: 2, ragdoll: -1, poodle: -4 }
  if (a.coat === 'often') weights.coat = { ragdoll: 2, poodle: 2 }
  if (a.time === 'plenty') weights.time = { siamese: 2, poodle: 1, labrador: 1 }
  if (a.time === 'regular') weights.time = { british: 1, whippet: 1 }
  if (a.kind === 'cat') {
    weights.voice = a.voice === 'fine' ? { siamese: 1 } : { siamese: -6, british: 1 }
  } else if (a.walks === 'sport') {
    weights.walks = { labrador: 5, poodle: 3, whippet: 1 }
  } else if (a.walks === 'walk') {
    weights.walks = { whippet: 2, labrador: -4 }
  }

  const score = (b: Breed) => Object.values(weights).reduce((sum, w) => sum + (w[b.id] ?? 0), 0)
  const ranked = breeds
    .filter((b) =>
      a.kind === 'either' ? a.walks !== 'home' || b.species === 'cat' : b.species === a.kind,
    )
    .sort((left, right) => score(right) - score(left))

  function reasons(breed: Breed) {
    const fits: string[] = []
    const conflicts: string[] = []
    for (const q of survey(a)) {
      const weight = weights[q.id]?.[breed.id]
      const option = q.options.find(([value]) => value === a[q.id])
      if (weight && option) (weight > 0 ? fits : conflicts).push(option[1])
    }
    return { fits, conflicts }
  }
  return { ranked, preparations, reasons }
}

export function preference(a: Answers) {
  const company = {
    quiet: '各自自在，偶尔亲近',
    close: '安静地待在彼此身边',
    play: '一起玩耍、一起学新本领',
  }
  const activity =
    a.kind === 'cat'
      ? a.voice === 'quiet'
        ? '你更喜欢安静的家。'
        : '你也喜欢听猫咪回应你。'
      : a.walks === 'home'
        ? '你暂时没法每天遛狗。'
        : a.walks === 'sport'
          ? '你每天都能安排充足的户外运动。'
          : '你可以每天带它出门活动。'
  return `你期待${company[a.company!]}。${activity}`
}
