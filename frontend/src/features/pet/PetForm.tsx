import { useState, type FormEvent } from 'react'
import { ArrowRight, Cat, Dog, PawPrint } from 'lucide-react'
import { Link } from 'react-router'
import type { Breed } from '@/features/matching/breeds'
import { Feedback } from '@/components/Feedback'
import { localDate } from '@/utils/dates'
import { speciesNames, useCreatePet, type NewPet } from './profile'

const choices = [
  ['cat', Cat],
  ['dog', Dog],
  ['other', PawPrint],
] as const

export function PetForm({ owner, suggested }: { owner: number; suggested?: Breed }) {
  const create = useCreatePet(owner)
  const [species, setSpecies] = useState<NewPet['species']>(suggested?.species ?? 'cat')
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (create.isPending) return
    const fields = new FormData(e.currentTarget)
    const breed = String(fields.get('breed')).trim()
    create.mutate({
      ...(breed ? { breed } : {}),
      petName: String(fields.get('petName')).trim(),
      species,
      arrivalDate: String(fields.get('arrivalDate')) || null,
    })
  }
  return (
    <form className="pet-form sheet" onSubmit={submit}>
      <h1>为它建立档案</h1>
      <p className="subtitle">
        {suggested
          ? '已带入你的意向品种，按它的实际情况修改就好。'
          : '记下它的名字和种类，就可以开始写日记了。'}
      </p>
      <div>
        <label htmlFor="petName">它叫什么名字？</label>
        <input
          id="petName"
          name="petName"
          className="field"
          placeholder="例如，奶糖"
          maxLength={30}
          required
          pattern=".*\S.*"
          title="请填写宠物的名字"
        />
      </div>
      <fieldset>
        <legend>宠物种类</legend>
        <div className="choices">
          {choices.map(([value, Icon]) => (
            <label key={value}>
              <input
                type="radio"
                name="species"
                value={value}
                checked={species === value}
                onChange={() => setSpecies(value)}
                className="sr-only"
              />
              <Icon aria-hidden size={19} />
              {speciesNames[value]}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="breed">
          品种 <span>（选填）</span>
        </label>
        <input
          key={species}
          className="field"
          id="breed"
          name="breed"
          maxLength={50}
          defaultValue={species === suggested?.species ? suggested.name : ''}
          placeholder="可以填写实际品种，也可以留空"
        />
      </div>
      <div>
        <label htmlFor="arrivalDate">
          到家日期 <span>（选填）</span>
        </label>
        <input
          type="date"
          id="arrivalDate"
          name="arrivalDate"
          className="field"
          max={localDate()}
        />
      </div>
      {create.error && <Feedback error={create.error} />}
      <button type="submit" disabled={create.isPending} className="primary">
        {create.isPending ? '正在保存' : '创建档案'}
        <ArrowRight size={18} aria-hidden />
      </button>
      <Link className="link" to="/app">
        返回选择
      </Link>
    </form>
  )
}
