@UC-VIBE-3
@world:security
Feature: Only the person's own Kehikot is answered
  Kehikot starts the module with a launch key, and the module answers a program's call only when it carries it.
  The doors the module hands a Vibe conversation, in its environment, send the key from that environment as their
  bearer token; the key itself is written in none of them.

  Scenario: The module answers a program only with Kehikot's launch key
    Given Kehikot started the module with a launch key
    When a program on this computer asks the module for its tools without the key
    Then it is refused for want of the key: "did not carry its launch key"
    When it asks again with the key
    Then the module’s tools are listed

  Scenario: A conversation's doors send the launch key, and none of them holds it
    Given Kehikot started the module with a launch key
    When the module hands a conversation the doors Kehikot gives it
    Then every door sends the launch key as its bearer token, from the session’s environment
    And the key itself is written in none of the doors
    And the conversation is started with the key in its environment
