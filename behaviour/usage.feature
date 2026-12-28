Feature: Say when a conversation is out of usage

  @UC-VIBE-14
  Scenario: Only the conversation whose payment was refused is out of usage, for fifteen minutes
    Given a Vibe conversation works beside another one
    When its turn fails with "model_billing_denied", saved a moment after it ends
    Then only that conversation is out of usage, in its own space
    And it is still said when the Inbox list is full
    When 14 minutes pass
    And the module restarts
    Then only that conversation is out of usage, in its own space
    When 1 minutes pass
    Then no conversation is out of usage
    When the module restarts
    Then no conversation is out of usage

  @UC-VIBE-14
  Scenario: A later answer ends the limit, whatever order the turns are saved in
    Given a Vibe conversation works beside another one
    When its turn fails with "completion_billing_denied"
    Then only that conversation is out of usage, in its own space
    When a turn completes, saved before the one that failed
    Then no conversation is out of usage
    When the refused turn is read again on its own
    Then no conversation is out of usage

  @UC-VIBE-14
  Scenario: Any other failure is not a usage limit
    Given a Vibe conversation works beside another one
    When its turn fails with "completion_rate_limited"
    And its turn fails with "model_stream_failed"
    And its turn is stopped
    Then no conversation is out of usage
    When its turn fails with "model_billing_denied"
    And its turn fails with "model_stream_failed"
    And its turn is stopped
    Then only that conversation is out of usage, in its own space

  @UC-VIBE-14
  Scenario: A turn with no readable time says nothing
    Given a Vibe conversation works beside another one
    When refused turns are saved with a missing, a malformed and a future time
    Then none of them put it out of usage
