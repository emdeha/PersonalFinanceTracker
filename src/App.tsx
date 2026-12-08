import { useState } from 'react'
import './App.css'

type Expense = {
  readonly name: string
  readonly amount: string
}

const formatAmount = (amount: number): string =>
  Number.isInteger(amount) ? String(amount) : amount.toFixed(2)

function App() {
  return <Home />
}

function Home() {
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [expenses, setExpenses] = useState<ReadonlyArray<Expense>>([])

  const total = expenses.reduce((sum, expense) => sum + Number(expense.amount), 0)

  const addExpense = () => {
    setExpenses([...expenses, { name, amount }])
    setName('')
    setAmount('')
  }

  return (
    <>
      <div>Home</div>
      <input
        placeholder="Enter name..."
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <input
        placeholder="Enter amount..."
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
      />
      <button onClick={addExpense}>Add</button>
      <table>
        <tbody>
          {expenses.map((expense, index) => (
            <tr key={index}>
              <td>{expense.name}</td>
              <td>{expense.amount}</td>
            </tr>
          ))}
          <tr>
            <td>Total</td>
            <td>{formatAmount(total)}</td>
          </tr>
        </tbody>
      </table>
    </>
  )
}

export default App
