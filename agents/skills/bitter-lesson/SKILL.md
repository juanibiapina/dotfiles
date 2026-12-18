---
name: bitter-lesson
description: Use when deciding how to solve a problem.
---

In the long run, general approaches that scale with available computational power tend to outperform approaches based on domain-specific understanding, because they are better at taking advantage of the falling cost of computation over time.

Examples:

- **Game playing.** In chess, the first computer to defeat a world champion relied on a relatively simple search algorithm, scaled up with large amounts of specialized hardware. It beat earlier attempts to exploit the structure of chess or to encode grandmaster knowledge directly. In Go, AlphaGo relied much less on expert knowledge of the game than earlier systems, and AlphaGo Zero surpassed it by removing human expertise completely and training only by self-play.
- **Speech recognition.** General-purpose models trained on large numbers of speech samples consistently outperformed hand-crafted approaches, and deep learning has continued this trend.
- **Computer vision.** Algorithms built to approximate the human visual system, such as explicitly encoded edge detection, were outperformed by convolutional neural networks that make far fewer assumptions about how vision works.
- **Reinforcement learning.** General methods that stabilize gradient-based learning significantly outperform improvements specific to reinforcement learning, across a variety of environments.

Time is better invested in simple, scalable solutions that take advantage of growing computation than in ever more complex human insight. Two general techniques have been shown to scale effectively: search and learning. People are slow to accept this because it gives human insight a smaller role than they expect.

Assumptions still matter: without the right implicit assumptions, generalization is impossible. But flexible methods have so far always outperformed handcrafted domain knowledge in the long run.

For language models, understand their capabilities and limitations, so you avoid spending effort on problems that are likely to be solved by scale alone.
