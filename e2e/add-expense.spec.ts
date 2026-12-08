import { test, expect, type Page } from '@playwright/test'

type Expense = {
  readonly name: string
  readonly amount: string
}

const nameField = (page: Page) => page.getByPlaceholder('Enter name...')

const amountField = (page: Page) => page.getByPlaceholder('Enter amount...')

const expenseRows = (page: Page) =>
  page
    .getByRole('row')
    .filter({ hasNot: page.getByRole('columnheader') })
    .filter({ hasNot: page.getByRole('textbox') })
    .filter({ hasNotText: 'Total' })

const totalAmount = (page: Page) =>
  page.getByRole('row').filter({ hasText: 'Total' }).getByRole('cell').nth(1)

const addExpense = async (page: Page, expense: Expense) => {
  await nameField(page).fill(expense.name)
  await amountField(page).fill(expense.amount)
  await page.getByRole('button', { name: 'Add' }).click()
}

const expectExpenses = async (page: Page, expenses: ReadonlyArray<Expense>) => {
  await expect(expenseRows(page)).toHaveCount(expenses.length)

  await Promise.all(
    expenses.map(async (expense, index) => {
      const cells = expenseRows(page).nth(index).getByRole('cell')
      await expect(cells.nth(0)).toHaveText(expense.name)
      await expect(cells.nth(1)).toHaveText(expense.amount)
    }),
  )
}

const expectTotal = async (page: Page, total: string) => {
  await expect(totalAmount(page)).toHaveText(total)
}

test.describe('Feature: Add an expense', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/')
  })

  test('Starting with no expenses', async ({ page }) => {
    await expectExpenses(page, [])
    await expectTotal(page, '0')
  })

  test('Adding an expense', async ({ page }) => {
    await addExpense(page, { name: 'Coffee', amount: '5' })

    await expectExpenses(page, [{ name: 'Coffee', amount: '5' }])
    await expectTotal(page, '5')
  })

  test('The input fields are cleared after adding an expense', async ({ page }) => {
    await addExpense(page, { name: 'Coffee', amount: '5' })

    await expect(nameField(page)).toHaveValue('')
    await expect(amountField(page)).toHaveValue('')
  })

  test('Adding multiple expenses', async ({ page }) => {
    await addExpense(page, { name: 'Coffee', amount: '5' })
    await addExpense(page, { name: 'Groceries', amount: '30' })

    await expectExpenses(page, [
      { name: 'Coffee', amount: '5' },
      { name: 'Groceries', amount: '30' },
    ])
    await expectTotal(page, '35')
  })

  test('Adding an expense with a decimal amount', async ({ page }) => {
    await addExpense(page, { name: 'Bus ticket', amount: '2.50' })

    await expectExpenses(page, [{ name: 'Bus ticket', amount: '2.50' }])
    await expectTotal(page, '2.50')
  })

  test.describe('An expense with missing or invalid data is not added', () => {
    const invalidExpenses: ReadonlyArray<Expense> = [
      { name: '', amount: '5' },
      { name: 'Coffee', amount: '' },
      { name: 'Coffee', amount: 'abc' },
      { name: 'Coffee', amount: '0' },
      { name: 'Coffee', amount: '-5' },
    ]

    invalidExpenses.forEach((expense) => {
      test(`name "${expense.name}" and amount "${expense.amount}"`, async ({ page }) => {
        await addExpense(page, expense)

        await expectExpenses(page, [])
        await expectTotal(page, '0')
      })
    })
  })
})
