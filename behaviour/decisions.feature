@UC-VIBE-13
Feature: Decide each question separately
  Scenario: Two identical questions survive a new task and a restart
    Given Vibe asks the same question twice
    When I start unrelated work and a report arrives
    Then both choices remain available for each question after restart
    When I reply from the Inbox and the reply arrives twice
    Then only the other question remains pending

  Scenario: Address a specific question in chat
    Given Vibe asks the same question twice
    When I reply by code and cancel the other question
    Then the two questions have separate outcomes

  Scenario: A replacement needs confirmation
    Given Vibe asks the same question twice
    When I explicitly replace the older question with the newer one
    Then only the other question remains pending
