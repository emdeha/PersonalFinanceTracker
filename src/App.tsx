import { useState } from 'react'
import './App.css'

type Expense = {
  readonly name: string
  readonly amount: string
}

function App() {
  return <Home />
}

function Home() {
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [expense, setExpense] = useState<Expense | undefined>(undefined)

  const total = expense ? Number(expense.amount) : 0

  const addExpense = () => {
    setExpense({ name, amount })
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
          {expense && (
            <tr>
              <td>{expense.name}</td>
              <td>{expense.amount}</td>
            </tr>
          )}
          <tr>
            <td>Total</td>
            <td>{total}</td>
          </tr>
        </tbody>
      </table>
    </>
  )
}

export default App
