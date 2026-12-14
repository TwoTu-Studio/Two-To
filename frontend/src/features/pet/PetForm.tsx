import { useState, type FormEvent } from 'react'
import { ArrowRight, Cat, Dog, PawPrint } from 'lucide-react'
import { Feedback } from '@/components/Feedback'
import { localDate } from '@/utils/dates'
import { speciesNames, useCreatePet, type NewPet } from './profile'

const choices = [
  ['cat', Cat],
  ['dog', Dog],
  ['other', PawPrint],
] as const

export function PetForm({ owner }: { owner: number }) {
  const create = useCreatePet(owner)
  const [species, setSpecies] = useState<NewPet['species']>('cat')
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (create.isPending) return
    const fields = new FormData(e.currentTarget)
    create.mutate({
      petName: String(fields.get('petName')).trim(),
      species,
      arrivalDate: String(fields.get('arrivalDate')) || null,
    })
  }
  return (
    <form className="pet-form sheet" onSubmit={submit}>
      <h1>为它建立档案</h1>
      <p className="subtitle">记下它的名字和种类，就可以开始写日记了。</p>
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
    </form>
  )
}
