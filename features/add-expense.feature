Feature: Add an expense
  As a person tracking my spending
  I want to add an expense with a name and an amount
  So that I can see what I spent and how much it adds up to

  Background:
    Given I am on the Personal Finance Tracker page

  Scenario: Starting with no expenses
    Then I see no expenses in the list
    And the total is 0

  Scenario: Adding an expense
    When I enter "Coffee" as the name
    And I enter "5" as the amount
    And I click "Add"
    Then I see an expense "Coffee" with amount 5 in the list
    And the total is 5

  Scenario: The input fields are cleared after adding an expense
    When I add an expense "Coffee" with amount 5
    Then the name field is empty
    And the amount field is empty

  Scenario: Adding multiple expenses
    When I add an expense "Coffee" with amount 5
    And I add an expense "Groceries" with amount 30
    Then I see the expenses in this order:
      | Name      | Amount |
      | Coffee    | 5      |
      | Groceries | 30     |
    And the total is 35

  Scenario: Adding an expense with a decimal amount
    When I add an expense "Bus ticket" with amount 2.50
    Then I see an expense "Bus ticket" with amount 2.50 in the list
    And the total is 2.50

  Scenario Outline: An expense with missing or invalid data is not added
    When I enter "<name>" as the name
    And I enter "<amount>" as the amount
    And I click "Add"
    Then I see no expenses in the list
    And the total is 0

    Examples:
      | name   | amount |
      |        | 5      |
      | Coffee |        |
      | Coffee | abc    |
      | Coffee | 0      |
      | Coffee | -5     |
