---
layout: post
title: "What the critic is trying to tell you: explained variance in PPO"
date: 2026-12-26 00:00:00
categories: "ai hvac control"
published: true
comments: true
noindex: false
use_math: true
author: Antoine Galataud
description: "A heating controller earned its best reward just as its critic's explained variance approached −1. What did the critic pick up, and what did it take to find the problem?"
---

## A training run that looked almost right

In a [previous article]({% post_url 2026-11-26-residential-heating-drl-case-study %}), I described how I trained a controller to heat a house. Every 15 minutes, it makes two decisions: whether to enable heating and what water temperature to request. The objective is to keep the house comfortable while using as little energy as possible.

During one of the training runs with a simulated heat pump, the reward was converging nicely. Value loss was decreasing, policy entropy was gradually coming down and there was no sustained spike in KL divergence to suggest unusually large policy updates.

One curve bothered me. The critic's **explained variance** (EV) had started out mostly positive, peaked at 0.81, then slowly drifted below zero and stayed there most of the time.

<figure>
  <a href="{{ '/assets/explained-variance/training.svg' | relative_url }}"><img src="{{ '/assets/explained-variance/training.svg' | relative_url }}" width="860" height="778" alt="Over 938 iterations, mean reward approaches zero and value loss falls. Explained variance gradually crosses zero and remains mostly negative." decoding="async"></a>
  <figcaption>Each dot is one training report, covering 32000 simulation steps. Lines show trailing 25-iteration medians. The first two plots use logarithmic scale.</figcaption>
</figure>

EV was negative in just 3 of the first 100 iterations and in 91 of the last 100. At iteration 926, the best mean episode reward of the entire run coincided with an EV of −0.95.

Then I looked at the heating metrics. In that iteration, the house barely fell below its setpoint, yet the heat pump used an average of 2.3 Wh per day.

Was the critic struggling to predict the cost of heating the house, or had the policy found a way around the problem?

## What explained variance tells us

Consider a cold morning, an hour before the thermostat is due to switch from the night setback to the daytime setpoint. The actor decides whether to start heating. The critic estimates the discounted sum of rewards we can expect from now on if we follow the current policy.

Why do we need that estimate? Heating on a cold morning is expensive even if we make all the right decisions. To learn from the decision to start now, we'd like to know whether things turned out better or worse than expected given how cold the house was. The critic provides that baseline.

Call the critic's predictions $\hat V$ and the values it's trained to predict $Y$. Explained variance asks how much of the variation across those targets disappears when we subtract the predictions:

$$
\mathrm{EV} = 1 - \frac{\mathrm{Var}(Y-\hat V)}{\mathrm{Var}(Y)}.
$$

If the critic always predicts the same value, subtracting it shifts all targets by the same amount. Their variance doesn't change.

* **Close to one:** the critic tracks differences between situations well. It can still be systematically too optimistic or pessimistic, since a constant error has zero variance.
* **Close to zero:** subtracting the predictions makes little difference to the spread of the targets.
* **Negative:** the residuals vary more than the targets themselves. This can happen even if the critic correctly identifies the more expensive mornings but greatly exaggerates the difference.

EV is relative to how much variation there is to explain. When the targets cluster tightly, even small prediction errors can give a very negative score. If the targets are identical, the ratio is undefined.

Crucially, **EV says nothing about whether the outcomes are desirable**. A controller that routinely misses the morning setpoint by a predictable amount can have an excellent critic. And a negative EV can't tell us whether the problem lies in the critic, its inputs or the environment.

## EV in Ray RLlib's PPO implementation

There's a small but important detail in [Proximal Policy Optimization (PPO)](https://arxiv.org/abs/1707.06347). The reward curve above summarizes completed episodes. The critic makes a prediction at each time step, and its target needn't be the return subsequently observed from that step.

The advantage of taking action $a$ in state $s$ is the difference between the expected return for that action and the average return over actions the policy $\pi$ would take in the same state:

$$
A^\pi(s,a) = Q^\pi(s,a) - V^\pi(s).
$$

On our cold morning, $Q^\pi(s,a)$ is the expected return if we start heating now and follow the policy afterwards. $V^\pi(s)$ is the expected return from the same morning if we simply follow the policy, whether it would start heating now or wait. A positive advantage means starting now does better than the policy does on average from that state, even if it uses more electricity in the short term.

With [generalized advantage estimation (GAE)](https://arxiv.org/abs/1506.02438), we compare the value estimate at each step with the reward just received plus the discounted estimate of what's left. GAE combines these prediction errors over successive steps to estimate the advantage $\hat A_t$.

Let $X_t$ denote the information available to the critic at time $t$, including any history. [RLlib adds the advantage](https://github.com/ray-project/ray/blob/ray-2.49.0/rllib/evaluation/postprocessing.py#L123-L131) to the value prediction stored when the policy interacted with the simulator:

$$
Y_t = V_{\mathrm{old}}(X_t) + \hat A_t.
$$

The [Torch PPO learner](https://github.com/ray-project/ray/blob/ray-2.49.0/rllib/algorithms/ppo/ppo_torch_policy.py#L139-L168) compares its current predictions with those targets to compute EV. [RLlib floors the score at −1](https://docs.ray.io/en/latest/rllib/api/doc/ray.rllib.utils.torch_utils.explained_variance.html), whereas the formula has no lower bound.

So the critic helps construct the very targets against which we assess it. A good fit doesn't guarantee accurate predictions of realized returns, a distinction explored by [Ilyas et al.](https://arxiv.org/abs/1811.02553)

## Where did the heat come from?

Back to the heat pump. I plotted EV against electricity consumption for the last 100 iterations. The reports in which the critic looked particularly bad included the ones in which the heating system looked remarkably efficient.

<figure>
  <a href="{{ '/assets/explained-variance/heating.svg' | relative_url }}"><img src="{{ '/assets/explained-variance/heating.svg' | relative_url }}" width="860" height="490" alt="In the final 100 reports, iteration 926 has the lowest heat pump consumption and EV of −0.95, while iteration 857 has the highest consumption and EV of 0.35." loading="lazy" decoding="async"></a>
  <figcaption>Each point pairs the learner's EV with mean daily heat pump electricity for the same iteration. Weather and heating demand varied across training episodes.</figcaption>
</figure>

At iteration 857, EV was positive, but the house accumulated an average of 2.59 degree-hours of underheating per day. At iteration 926, underheating was almost nonexistent. Of the 320 episodes in that report, 311 earned exactly zero, the best score I saw.

A mild day could easily explain a heat pump sitting idle in a comfortable house. What I wanted to know was what happened when the controller actually requested heat.

Replaying the recorded commands in EnergyPlus 25.2 revealed a particular sequence. The controller left heating enabled and lowered the water temperature setpoint. Circulation stopped. The water temperatures reported at the nodes stayed high, and the baseboard continued delivering heat to the room.

At noon on 4 January, the replay reported 2270 W of heat from the baseboard, 0 kg/s of water flow and 0 W of electricity for the heat pump, backup heater and circulation pump combined. It's ok to assume that a hot radiator keeps warming a room for a while after the pump stops. As it gives up that stored heat, it cools down. But what made this replay suspicious was the sustained heat delivery with no circulation and no corresponding cooling of the water nodes. 

That explains the appeal of keeping heating enabled at a low setpoint. The policy could get heat without paying for it. The policy learned to exploit a flaw in the simulator.

Does that explain the negative EV? It gives us a plausible mechanism. If cold mornings can be heated almost for free, differences in weather and starting temperature that used to matter for the reward may now matter much less. A critic that still predicts those differences could make things worse than a constant baseline.

## Beyond explained variance

In this example, the episodes most worth investigating were the ones with the best rewards. Low electricity use and a comfortable house are exactly what we'd hope to see. On a cold day, though, we'd also want to know where the heat came from. Looking at water flow, temperatures and emitter output together after the setpoint dropped revealed what the daily totals hid.

This is where domain knowledge can help. In both investigating and designing a critic, we can ask what information is relevant to the task. The critic's job is to predict the cost of keeping the house comfortable.

Imagine two mornings with the same room temperature, outdoor conditions and upcoming setpoint. On the first, the house has been warm all night. On the second, the heating has just brought the air back to the same temperature after a long setback. The walls are still cold. Keeping the second house warm may take considerably more energy.

If the critic sees only that morning snapshot, it has to make the same prediction in both cases. If it tends to misjudge the cost of morning warm-ups, the overnight temperature curve and heating history might help it distinguish the two. A window of recent observations and actions is a simple place to start. Recurrent or attention-based models can feed in previous actions directly and keep a longer memory: an LSTM carries a summary forward, while a Transformer can attend back to earlier events in its memory window, such as the last heating cycle.

Now suppose the critic had learned to predict exactly when the simulator would deliver heat for free. Its EV might have been excellent. EV gives a reason to look closer, but even a perfect score wouldn't have told whether the policy had learned to solve the task. The goal was to keep a real house comfortable using less energy, not to earn a better reward by exploiting a flaw in the simulator.
