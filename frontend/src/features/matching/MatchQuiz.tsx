import { ArrowLeft, ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import type { Draft } from './draft'
import { answered, survey } from './quiz'

export function MatchQuiz({ draft, onChange }: { draft: Draft; onChange: (draft: Draft) => void }) {
  const { step, answers, editing } = draft
  const form = survey(answers)
  const question = form[step]!

  function choose(value: string) {
    const next = { ...answers, [question.id]: value }
    if (question.id === 'kind' && next.kind !== answers.kind) {
      delete next.walks
      delete next.voice
    }
    onChange({ answers: next, step, editing })
  }
  function advance() {
    const missing = form.findIndex((q) => !answered(q, answers))
    const target = editing ? (missing < 0 ? form.length : missing) : step + 1
    onChange({ answers, step: target, editing: editing && target < form.length })
  }
  return (
    <form
      className="sheet quiz"
      onSubmit={(e) => {
        e.preventDefault()
        if (answered(question, answers)) advance()
      }}
    >
      <div className="quiz-counter">
        <span>养宠测评</span>
        <span>
          第 {step + 1} / {form.length} 题
        </span>
      </div>
      <progress value={step + 1} max={form.length} aria-label="答题进度" />
      <h1 id="question">{question.title}</h1>
      <fieldset key={question.id} aria-labelledby="question">
        {question.options.map(([id, title, description]) => (
          <label key={id}>
            <input
              type="radio"
              name={question.id}
              value={id}
              checked={answers[question.id] === id}
              onChange={() => choose(id)}
            />
            <span>
              <strong>{title}</strong>
              <small>{description}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="quiz-controls">
        {step === 0 ? (
          <Link to="/" className="back-link">
            <ArrowLeft aria-hidden size={16} />
            返回选择
          </Link>
        ) : (
          <button
            type="button"
            className="back-link"
            onClick={() => onChange({ ...draft, step: step - 1 })}
          >
            <ArrowLeft aria-hidden size={16} />
            上一题
          </button>
        )}
        <button type="submit" className="primary" disabled={!answered(question, answers)}>
          {editing && form.every((q) => answered(q, answers))
            ? '更新报告'
            : step === form.length - 1
              ? '查看匹配报告'
              : '下一题'}
          <ArrowRight size={17} aria-hidden />
        </button>
      </div>
    </form>
  )
}
