import { useState } from "react";
import { AUDIENCE_LABELS, NEED_LABELS } from "../data/catalog.js";
import { navigate } from "../router.jsx";
import { BUDGETS } from "./Home.jsx";

const QUESTIONS = [
  { key: "audience", title: "Who is it for?", options: [["", "Anyone"], ...Object.entries(AUDIENCE_LABELS)] },
  { key: "need", title: "What do you need help with?", options: [["", "Any need"], ...Object.entries(NEED_LABELS)] },
  { key: "budget", title: "What is your budget?", options: [["", "Any budget"], ...BUDGETS] }
];

export default function ProductFinder() {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState({});
  const question = QUESTIONS[step];
  const last = step === QUESTIONS.length - 1;
  const next = () => {
    if (!last) return setStep(step + 1);
    navigate(`/products?${new URLSearchParams(Object.entries(answers).filter(([, v]) => v))}`);
  };
  return (
    <div className="section page-quiz">
      <div className="container quiz-wrap">
        <h1>Product Finder</h1>
        <p className="quiz-step" role="status">Question {step + 1} of {QUESTIONS.length}</p>
        <div className="quiz-progress" aria-hidden="true"><div className="quiz-progress-bar" style={{ width: `${(step / QUESTIONS.length) * 100}%` }} /></div>
        <div className="quiz-card">
          <h2 id="quiz-title">{question.title}</h2>
          <div className="quiz-options" role="group" aria-labelledby="quiz-title">
            {question.options.map(([value, label]) => (
              <button type="button" key={value} aria-pressed={answers[question.key] === value}
                className={`quiz-option${answers[question.key] === value ? " is-selected" : ""}`}
                onClick={() => setAnswers({ ...answers, [question.key]: value })}>{label}</button>
            ))}
          </div>
          <div className="quiz-nav">
            <button type="button" className="btn btn-outline" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</button>
            <button type="button" className="btn" disabled={answers[question.key] === undefined} onClick={next}>{last ? "Show me products" : "Next"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
