@world:program
Feature: Work with Vibe

  @UC-VIBE-6
  Scenario: Start and resume the selected conversation
    Given a new Vibe conversation
    When I start Auth
    Then the initial launch uses the Vibe start arguments
    When I reopen the recorded conversation
    Then the launch selects its exact session

  @UC-VIBE-6
  Scenario: Prepare without changing the project
    Given a new Vibe conversation
    When the host requests a read-only launch
    Then the launch uses the Vibe read-only controls

  @UC-VIBE-7
  Scenario: Follow the turn through a request for help
    Given a new Vibe conversation
    When Vibe reports activity, a request and the end of the turn
    Then the conversation works, needs me and finishes in order

  @UC-VIBE-8
  Scenario: Use a supported space setting and fall back on older versions
    Given Vibe advertises smart-approve
    When a space requests smart-approve
    Then the requested mode is passed
    When an older copy advertises no modes
    And a space requests smart-approve
    Then the launch leaves the program default alone

  @UC-VIBE-9
  Scenario: Read the invocation rule for a manual skill
    Given a module offers a manual skill
    When the session notes list it
    Then I see the command and who may invoke it

  @UC-VIBE-6
  Scenario: Keep an ambiguous brief out of command parsing
    Given a new Vibe conversation
    When I start with the brief resume
    Then the brief is delivered as task text

  @UC-VIBE-10
  Scenario: Choose another conversation and control context
    Given the introduction is open beside a build conversation
    When I inspect the conversation menu
    Then I can switch, start or disconnect and inspect the notes
    And I can compact while clearing requires confirmation

  @UC-VIBE-11
  Scenario: Connect an unplaced conversation
    Given a new conversation, not connected yet
    When I inspect the footer
    Then the footer offers copy-here

  @UC-VIBE-11
  Scenario: Recover after the project moves
    Given the session ended, its folder renamed
    When I inspect the footer
    Then the footer offers restart-moved and dismiss-moved and resume

  @UC-VIBE-12
  Scenario: Inspect a failed installation and retry
    Given nothing connected, the program missing
    When I inspect the footer
    Then the footer offers install-log and try-again

  @UC-VIBE-8
  Scenario: Apply the project model to one process
    Given I choose a Vibe model
    When I start a session with that model
    Then only the process model override is supplied

  @UC-VIBE-8
  Scenario: Run in an extra folder with a space policy
    Given I normally use the ask agent
    When a space requests smart approval with a second folder
    Then the extra folder and policy replace the agent selection

  @UC-VIBE-10
  Scenario: Keep child sessions out of my conversations
    Given I have a Vibe parent session
    When a child record names that parent
    Then it belongs to its parent and is not a personal conversation

  @UC-VIBE-10
  Scenario: Read the Vibe context meter from the latest projection
    Given a recorded Vibe session
    When Vibe records usage without a total
    Then the meter counts input and output once
