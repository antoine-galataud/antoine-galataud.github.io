---
layout: post
title: "Optimizing residential heating with AI: a case study"
date: 2026-12-14 12:00:00 +0100
categories: "ai hvac control"
comments: true
use_math: true
author: Antoine Galataud
description: "A detailed workflow for residential heating system optimization that extends beyond simulation"
---

<link rel="stylesheet" href="{{ '/assets/residential-heating/article.css' | relative_url }}">

<div class="heating-study" markdown="1">

**TL;DR**: I replaced my home thermostat with a custom controller trained on a thermal model calibrated from one week of measurements. It runs locally and sets the heating request and boiler water temperature every 15 minutes. Over 24 days in two stages, compared with nine days of on/off control, it reached the morning target on time on 22 of 23 mornings, cut the time spent below target from 22.3% to 9.6%, and used 9.3% less weather-adjusted gas, although the experiment remains too short to establish a statistically significant saving. Under the same weather, it also used 15.6% less heating gas than last winter's thermostat. In simulation, the same pipeline applied to a heat pump cut annual heating electricity by 22-37% against rule-based controllers.

> **Update, 28 December 2026.** The learned controller has been back in control since 13 December. This update adds the 15 days of that second stage to the [comfort](#analyzing-temperature-distributions) and [energy](#heating-energy-benchmark) results, and compares this winter's gas use with last winter's ([Comparison with last winter](#comparison-with-last-winter)).

## Introduction

Space heating accounts for about two-thirds of residential energy consumption in France, roughly one-fifth of the country’s total final energy consumption ([SDES, *Chiffres clés de l'énergie*](https://www.statistiques.developpement-durable.gouv.fr/chiffres-cles-de-lenergie-edition-2024)). Improving how heating systems are controlled could therefore matter at scale.

After several years working on building control, I wanted to explore how much of that experience could be applied closer to home.

My existing thermostat followed a schedule and switched heating on and off around a temperature threshold. Yet my boiler exposed considerably more control capabilities. Could a controller learn when to start heating, how hot the water should be, and how to adapt both decisions to the weather and the thermal response of my house?

To investigate this, I built my own thermostat, instrumented the heating system and trained a reinforcement-learning controller in simulation.

Finally, I explored the same workflow with a simulated heat pump, and discuss what it would take to extend the approach to other homes and heating systems.

## The house and the heating system

<figure class="hs-aside hs-right">
  <a href="{{ '/assets/residential-heating/house-geometry.svg' | relative_url }}"><img src="{{ '/assets/residential-heating/house-geometry.svg' | relative_url }}" width="1200" height="900" alt="Reconstructed pitched-roof house envelope, with approximate windows." decoding="async"></a>
  <figcaption>Geometric reconstruction from open building data and IGN LiDAR.</figcaption>
</figure>

The installation is a house near Rouen, in northern France. A condensing gas boiler supplies domestic hot water (DHW) and a conventional hydronic radiator loop. The boiler retains its internal modulation, DHW priority and equipment protections.

The [French National Building Database, BDNB](https://bdnb.io/), produced by the [CSTB](https://www.cstb.fr/) by cross-referencing public datasets (cadastre, IGN BD TOPO, energy-performance certificates and others), provides initial envelope information. The retrieved record indicates two storeys, an approximately 125 m² footprint, a tiled roof with rooms beneath the roof slopes, internally insulated walls and double glazing. Footprint is not conditioned floor area and the database is not an as-built survey, so the following table is only indicative of the envelope's thermal properties.

| Envelope property | Retrieved BDNB value |
| --- | ---: |
| Exterior-wall U-value | 0.50 W/(m² K) |
| Roof U-value | 0.25 W/(m² K) |
| Window U-value | 2.60 W/(m² K) |
| Window solar factor | 0.46 |
| Glazing | Double glazing |
| Ground-floor U-value | Not available |

These attributes come from administrative and energy-certificate records, without measurement. They cannot identify the building's thermal dynamics, which the following sections derive from measured data.

This reconstruction provides useful context for understanding the building and estimating its initial characteristics. For control purposes, however, I wanted to investigate a more practical question. How much of this detail is actually necessary to learn the building’s thermal response?

<details class="hs-animation">
  <summary>Animated view of the reconstructed envelope</summary>
  <img src="{{ '/assets/residential-heating/house-rotation.gif' | relative_url }}" width="956" height="724" alt="Rotating view of the reconstructed house, including roof slopes and approximate glazing." loading="lazy" decoding="async">
</details>

## A smart thermostat built for learned control

I built a custom thermostat to replace my Siemens REV24, that was operated as a scheduled on/off controller, without recovery or optimal start. 

The new thermostat adds instrumentation and boiler control. It is built around a Raspberry Pi Compute Module 5. An isolated eBUS adapter reads boiler measurements and writes the heating-enable state and flow-temperature target. The interface remains available on the local network and on a touchscreen.


| Component | Role and relevant specification |
| --- | --- |
| Raspberry Pi Compute Module 5 | Local application and inference; four Cortex-A76 cores at 2.4 GHz. |
| Sensirion SHT45, Adafruit breakout | I²C room temperature and relative humidity; manufacturer typical accuracy ±0.1°C from 5-60°C, ±1% RH from 20-70% RH. |
| eBUS Adapter Shield C6 | ESP32-C6 interface with galvanic isolation; USB serial connection to the host. |
| Raspberry Pi Touch Display 2 | 5-inch, 720 × 1280-pixel touchscreen. |
| Custom carrier and printed enclosure | Integration design for a Compute Module 5, display, adapter and separate sensor pod. |

<figure class="hs-aside hs-left">
  <a href="{{ '/assets/residential-heating/enclosure-cad.webp' | relative_url }}"><img src="{{ '/assets/residential-heating/enclosure-cad.webp' | relative_url }}" width="1600" height="645" alt="Front and open-rear CAD views of the enclosure, showing a separate ventilated sensor pod." loading="lazy" decoding="async"></a>
  <figcaption>Enclosure CAD. The pod separates the room sensor from the processor and display. This design was used for all measurements and controls in this case study.</figcaption>
</figure>

The sensor sits in a separate, ventilated pod, rather than in the warm electronics cavity. The narrow connection and sealed cable passage are intended to reduce conductive heating and warm-air contamination. Temperature sensor accuracy was also checked against two other local references (Siemens REV24 and Shelly Gen3 H&T).

<figure class="hs-aside hs-right">
  <a href="{{ '/assets/residential-heating/carrier-board.svg' | relative_url }}"><img src="{{ '/assets/residential-heating/carrier-board.svg' | relative_url }}" alt="KiCad carrier-board assembly drawing, including compute-module, display and sensor connections." loading="lazy" decoding="async"></a>
  <figcaption>KiCad assembly view of the integration design.</figcaption>
</figure>

On the right, the carrier board design that holds the Compute Module 5, the eBUS adapter and the display connector. The sensor pod is not shown.

### Measurements and controls

The indoor log records temperature, humidity and the room-temperature target. Boiler telemetry includes requested and measured flow temperature, return temperature, flame state, fan speed, pump power, water pressure and, while available, requested modulation. Separate logs record DHW draws, heating requests, cumulative heating/DHW energy estimates and detected heating starts.

The thermostat has two modes. Basic mode is an on/off controller with a 0.2°C dead band; it provides the measured on/off baseline, as the Siemens REV24 was not used during the experiment. Smart mode chooses to enable or disable heating, and flow temperature, every 15 minutes.

<div class="hs-screens">
  <figure>
    <a href="{{ '/assets/residential-heating/ui-idle.webp' | relative_url }}"><img src="{{ '/assets/residential-heating/ui-idle.webp' | relative_url }}" width="1280" height="720" alt="Idle display with numbered room temperature, humidity and smart-control indicators." loading="lazy" decoding="async"></a>
    <figcaption><strong>Idle:</strong> 1 Room temperature; 2 Relative humidity; 3 Smart mode active.</figcaption>
  </figure>
  <figure>
    <a href="{{ '/assets/residential-heating/ui-settings.webp' | relative_url }}"><img src="{{ '/assets/residential-heating/ui-settings.webp' | relative_url }}" width="1280" height="720" alt="Settings screen with Basic and Smart control modes and links to boiler and energy information." loading="lazy" decoding="async"></a>
    <figcaption><strong>Configuration:</strong> 1 Basic/Smart selection; 2 Boiler controls; 3 Energy accounting.</figcaption>
  </figure>
  <figure>
    <a href="{{ '/assets/residential-heating/ui-boiler.webp' | relative_url }}"><img src="{{ '/assets/residential-heating/ui-boiler.webp' | relative_url }}" alt="Boiler screen showing heating demand, DHW draw, commanded flow temperature and measured flow and return temperatures." loading="lazy" decoding="async"></a>
    <figcaption><strong>Boiler:</strong> heating and DHW requests, desired flow target temperature and actual water temperatures.</figcaption>
  </figure>
</div>

## Identifying a useful thermal model

### Selecting informative data

Temperature logs collected during steady conditions contain little information about heat capacity or heating response. Changes in target temperature, heat-up periods and subsequent cooling are more informative.

The preparation pipeline averages measurements into 15-minute intervals, then candidate seven-day windows are ranked by temperature responses during the two hours following setpoint changes, weighted by completeness. Windows with more than 5% missing temperature samples are rejected. The target-building routine allows interpolation across short holes, up to four 15-minute samples.

The retained period is 28 October - 3 November 2026: seven contiguous days, 672 temperature samples, plus a preceding simulation day. It contains both morning recovery and night cooling. Outdoor temperature spans 5.6 - 15.4°C.

### A control surrogate

<figure class="hs-aside hs-right">
  <img src="{{ '/assets/residential-heating/zone-model.svg' | relative_url }}" width="700" height="490" alt="Effective square single-zone model with two glazed facades and an equivalent radiator." loading="lazy" decoding="async">
  <figcaption>The control surrogate has approximately 50 m² of floor area.
It is a deliberately simple single-zone model, built without a detailed survey of the house's construction.
  </figcaption>
</figure>

A small zone can stand in for the whole house because, in a lumped thermal model, temperature behavior depends on ratios, not absolute size. The zone obeys a simple energy balance:

$$
C_{\mathrm{th}}\,\frac{dT}{dt} = \dot Q_{\mathrm{heat}} - H_{\mathrm{loss}}\,(T - T_{\mathrm{out}})
$$

where:

- $$C_{\mathrm{th}}$$ is the effective thermal capacity (J/K), which measures how much heat the zone stores,
- $$H_{\mathrm{loss}}$$ is the heat-loss coefficient through the envelope and infiltration (W/K),
- $$\dot Q_{\mathrm{heat}}$$ is the delivered heating power (W).

Two quantities fully describe the response:

- Time constant $$\tau = C_{\mathrm{th}}/H_{\mathrm{loss}}$$: how fast the zone heats up or cools down.
- Steady-state rise $$\Delta T_{\mathrm{ss}} = \dot Q_{\mathrm{heat}}/H_{\mathrm{loss}}$$: how far above outdoor temperature constant heating can hold it.

A custom residential twin framework scales losses, heating supply and thermal mass with zone size, so these ratios stay the same at any size. A single-zone surrogate can approximate the dominant temperature response when these ratios and the relevant heating dynamics are represented adequately.

The calibrated EnergyPlus model is then deliberately simpler than the reconstructed house: a 7.07 × 7.07 × 2.5 m single zone, with equivalent thermal mass, glazing, infiltration and a hydronic radiator/boiler system.

Room temperature is the main adjustment target. Measured room targets and flow-temperature schedules are supplied as inputs. For each of the $$N$$ paired samples, the simulated zone temperature $$\widehat T_i(\theta)$$ (°C) under parameter vector $$\theta$$ should match the measured room temperature $$T_i$$ (°C). An optimizer searches $$\theta$$, running one simulation per evaluated parameter combination, to minimize the error.

<figure class="hs-wide">
  <a href="{{ '/assets/residential-heating/twin-fit.svg' | relative_url }}"><img src="{{ '/assets/residential-heating/twin-fit.svg' | relative_url }}" alt="Seven days of measured and simulated room temperature; the main cooling and recovery dynamics agree, while measured daytime oscillations remain." loading="lazy" decoding="async"></a>
  <figcaption>During the calibration week, the model tracks cooling and reheating more closely than the short daytime fluctuations. The root mean square error is 0.30°C.</figcaption>
</figure>

The best-trial model is rerun over the retained measurement week. For each sample $$i$$, the signed error is simulated minus measured temperature. The reported metrics are:

| Calibration metric | Value |
| --- | ---: |
| RMSE | 0.299°C |
| MAE | 0.188°C |
| Mean signed error | -0.078°C |
| CVRMSE | 1.489% |
| NMBE | -0.386% |

<details markdown="1"><summary>Metric definitions</summary>

With $$\overline T_{\mathrm{sim}}$$ and $$\overline T_{\mathrm{meas}}$$ denoting the respective arithmetic means in °C:

$$
e_i=\widehat T_i-T_i,\qquad
\mathrm{RMSE}=\sqrt{\frac{1}{N}\sum_{i=1}^{N}e_i^2},\qquad
\mathrm{MAE}=\frac{1}{N}\sum_{i=1}^{N}|e_i|
$$

$$
\mathrm{CVRMSE}=100\frac{\mathrm{RMSE}}{\overline T_{\mathrm{sim}}},\qquad
\mathrm{NMBE}=100\frac{N^{-1}\sum_{i=1}^{N}e_i}{\overline T_{\mathrm{meas}}}.
$$

</details>

Main fitted parameters are listed below. They reproduce the observed temperature response, but not necessarily the actual physical properties. For instance, high resistance, high infiltration and larger effective storage could compensate for one another.

| Equivalent fitted parameter | Best value |
| --- | ---: |
| Exterior-wall resistance | 5.00 m² K/W |
| Window U-value | 2.60 W/(m² K) |
| Solar heat-gain coefficient | 0.60 |
| Nominal infiltration | 1.40 air changes/h |
| Nominal equivalent radiator capacity | 3.90 kW |

## Learning the control policy

The policy is a neural network trained with deep reinforcement learning (DRL): it learns by trial and error on the surrogate model. The learning algorithm itself is model-free; the overall workflow can be considered model-based, since all training experience comes from the simulator and not from real interactions.

### Observation and action spaces

The policy receives an observation vector composed of room temperature and current target deficit, current and future outdoor conditions, time and encoded future target information.

The policy chooses a discrete heating-enable action and a flow-temperature target in 1°C increments. 

### Reward function for multi-objective optimization

At 15-minute step $$t$$, let $$S_t$$ be the scheduled room-temperature target (°C), $$T_t$$ the simulated room temperature (°C), and $$P_t$$ the mean simulated natural-gas input power during that step (W). The tolerated temperature deficit, measured in kelvins, and a simulated firing-start indicator are:

$$
d_t=\max\left(S_t-T_t-0.1\ ,0\right),\qquad
c_t=\mathbf{1}[P_{t-1}\leq1\ \mathrm{W}<P_t].
$$

Here, $$P_{t-1}$$ is the gas-input power in the preceding step, and $$\mathbf{1}[\cdot]$$ equals one when its condition is true and zero otherwise. The implemented dimensionless reward for each step is:

$$
r_t=-\left[
\min\left(d_t+\alpha\,d_t^2,\ D_{\max}\right)
+w_E\frac{P_t}{P_{\mathrm{ref}}}
+w_c\,c_t
\right].
$$

The terms penalize cold discomfort, gas input and boiler starts. All steps last 15 minutes, so the power term is proportional to interval energy. Here, $$\alpha\geq0$$ sets the quadratic growth of the discomfort penalty and $$D_{\max}$$ caps it; $$w_E$$ and $$w_c$$ are dimensionless reward weights for gas input and boiler starts. $$P_{\mathrm{ref}}$$ (W) is the power-normalization reference, which can be deduced from the estimated nominal heating capacity.

The energy used for training and by the thermostat itself is estimated in [Appendix A](#appendix-compute-footprint).

<figure class="hs-wide">
  <a href="{{ '/assets/residential-heating/training.svg' | relative_url }}"><img src="{{ '/assets/residential-heating/training.svg' | relative_url }}" alt="Training return improves and the training underheat penalty decreases over thirty million simulated steps." loading="lazy" decoding="async"></a>
  <figcaption>One training run, single seed. Lines show rolling medians; bands show the central 80% of that rolling window.</figcaption>
</figure>

### Evaluation on held-out simulation year

Over a simulated year, the learned controller used **9.3% less gas than the on/off thermostat following the same schedule**. It also brought the room much closer to 21°C by 06:00: the average shortfall fell from 1.43°C to 0.18°C.

I tested all three controllers against Rouen's 2025 weather (ERA5/CAMS), a year I kept out of training. I measured comfort against the same schedule throughout: 21°C from 06:00 and 18°C from 22:00.

- The *setback baseline* follows that schedule directly. It uses a constant 65°C flow temperature.
- The *constant baseline* holds 21°C day and night with a constant 75°C flow temperature. It gives up the night setback and runs a hotter loop, so it shows what comfort costs without any anticipation.

All other settings were identical.

<div class="hs-table" markdown="1" role="region" aria-label="Annual simulated performance" tabindex="0">

| Annual single-zone simulation | Setback baseline | Constant baseline | DRL policy |
| --- | ---: | ---: | ---: |
| Heating schedule | 18/21°C | 21°C | 18/21°C, anticipated |
| Flow temperature | 65°C | 75°C | Policy-decided |
| Gas input, kWh | 4420 | 4685 | 4009 |
| DRL gas savings | 9.3% | 14.4% | - |
| Deficit beyond 0.1 K, K·h | 572.1 | 0.0 | 33.9 |
| Mean deficit at 06:00, K | 1.432 | 0.0 | 0.177 |

</div>

The controller used less gas even though it started heating earlier. Lower water temperatures can help a condensing boiler run more efficiently, but the simulation doesn't separate that effect from changes in the amount of heat delivered. The constant baseline also changes two things at once: it removes the setback and raises the flow temperature.

### A brief analysis of policy decisions and anticipation

The clearest sign of anticipation is a heating request while the room is still warmer than the 18°C night target. There's no immediate need for heat, but the controller has a higher target to meet at 06:00.

<figure class="hs-wide">
  <a href="{{ '/assets/residential-heating/policy-response.svg' | relative_url }}"><img src="{{ '/assets/residential-heating/policy-response.svg' | relative_url }}" alt="DRL heating-enable frequency and enabled flow-temperature commands by hour and outdoor temperature." loading="lazy" decoding="async"></a>
  <figcaption>Joint heating decisions over the annual DRL rollout, including disabled intervals. Bubble area encodes the fraction of decisions enabling heating; colour encodes the median flow command when enabled. Bins span one hour and 1°C. Grey dots mark bins with at least five observations; crosses indicate always OFF.</figcaption>
</figure>

Both the frequency of heating requests and the water temperature vary with the weather. Most of the time, the controller keeps the water temperature low.

<figure class="hs-wide">
  <a href="{{ '/assets/residential-heating/anticipation-days-1.svg' | relative_url }}"><img src="{{ '/assets/residential-heating/anticipation-days-1.svg' | relative_url }}" alt="DRL room temperature, target, outdoor temperature, flow command and heating enable around the mornings of 14 January, 20 February and 21 March 2025." loading="lazy" decoding="async"></a>
  <figcaption>Each trace runs from 18:00 to noon the next day. Grey shading marks the night setback. Read outdoor temperature on the right axis. Faint flow commands indicate that heating is off.</figcaption>
</figure>

<figure class="hs-wide">
  <a href="{{ '/assets/residential-heating/anticipation-days-2.svg' | relative_url }}"><img src="{{ '/assets/residential-heating/anticipation-days-2.svg' | relative_url }}" alt="The same DRL anticipation traces for 20 October, 20 November and 26 December 2025." loading="lazy" decoding="async"></a>
  <figcaption>Additional examples illustrate overnight preparation and the morning response across seasons.</figcaption>
</figure>

Starting early also risks overheating. To check for both undershoot and overshoot, I kept the sign of the temperature error at 06:00.

<figure class="hs-wide">
  <a href="{{ '/assets/residential-heating/morning-error.svg' | relative_url }}"><img src="{{ '/assets/residential-heating/morning-error.svg' | relative_url }}" alt="Median and boxplot distributions of signed room-minus-target temperature error at 06:00, comparing the baseline and DRL policy by outdoor temperature." loading="lazy" decoding="async"></a>
  <figcaption>Morning error = room temperature minus 21°C. Negative values indicate undershoot.</figcaption>
</figure>

### Assessing generalization beyond calibration conditions

On the 65 simulated days with a mean outdoor temperature below 5°C, the learned controller cut the average morning shortfall from 2.76°C to 0.40°C compared with the setback baseline.

<figure class="hs-wide">
  <a href="{{ '/assets/residential-heating/generalization.svg' | relative_url }}"><img src="{{ '/assets/residential-heating/generalization.svg' | relative_url }}" alt="Across simulated 2025 mornings, the DRL policy has smaller setpoint deficits than the baseline, including cold days outside the calibration range." loading="lazy" decoding="async"></a>
  <figcaption>365 simulated mornings per panel. Grey spans the calibration week's daily mean outdoor temperatures. The dashed line is the 0.1 K tolerance. Mornings outside the grey span lie beyond the weather seen during calibration.</figcaption>
</figure>

Timing was still imperfect. Across the year, the room was within 0.1°C of target at 06:00 on 38.6% of mornings, up from 12.9% with the setback baseline.

But the policy has so far operated within the same simulator that generated its training experience. Would the behaviour survive the transition to a real boiler, imperfect weather forecasts, sensor measurements and occupants who occasionally change their minds?

## Real-world deployment

In November 2026, I handed control of my home's heating to the trained controller.

### Deployment architecture

I trained the controller on a GPU, but it runs locally on the thermostat's CPU.

<figure class="hs-wide">
  <a href="{{ '/assets/residential-heating/workflow.svg' | relative_url }}"><img src="{{ '/assets/residential-heating/workflow.svg' | relative_url }}" width="1000" height="615" alt="Offline measurement selection, model calibration and reinforcement learning training, followed by local inference with fallback and boiler guards." loading="lazy" decoding="async"></a>
  <figcaption>At each step, the thermostat normalizes the latest measurements and passes them to the network along with its state from the previous step.</figcaption>
</figure>

Episode resets occur at midnight or when the user changes the target. The recurrent state is kept between 15-minute steps and cleared at each reset. The policy does not learn from household interactions during deployment.

As a safeguard, missing policy artifacts, unavailable weather or stale room measurements select the basic thermostat. A pause or holiday also uses the basic control path. Boiler communication must be ready before commands can be applied, and DHW draws defer space-heating writes. Commands are refreshed because the boiler can overwrite them. Data handling is summarized in [Appendix B](#appendix-privacy).

### Experimental deployment schedule

<figure class="hs-wide">
  <a href="{{ '/assets/residential-heating/deployment-timeline.svg' | relative_url }}"><img src="{{ '/assets/residential-heating/deployment-timeline.svg' | relative_url }}" width="1000" height="244" alt="Timeline: technical tests 16-22 November, DRL policy 23 November - 1 December, transition 2 December, on/off baseline with 70°C flow 3-12 December, with 6 December excluded as an outlier, then DRL policy again 13-27 December, including a 24-hour absence on 24-25 December." loading="lazy" decoding="async"></a>
  <figcaption>Hatched days are excluded from all benchmarks. The first DRL stage and the on/off baseline are evaluated on nine days each, the second DRL stage on 15 days. The full schedule is in <a href="#appendix-deployment-schedule">Appendix C</a>.</figcaption>
</figure>

I scheduled the on/off thermostat to switch to 20°C an hour earlier because it couldn't anticipate the change. The learned controller resumed on the evening of 12 December and kept that 06:00 rise, so the second DRL stage and the baseline share the same schedule. In all stages, I measured comfort against the target actually in force, including manual changes.

For field comfort, at each valid five-minute sample $$t$$ let $$S_t$$ be the latest observed room target (°C) and $$T_t$$ the measured room temperature (°C). The instantaneous deficit is $$D_t=\max(S_t-T_t,0)$$ K. I integrate $$D_t$$ over valid samples in K·h and separately report the fraction of valid time with $$T_t<S_t-0.1\ \mathrm{K}$$.

I logged the number and timing of off-schedule changes, including pauses, which set the target to 7°C. Unlike scheduled changes, these requests give the controller no warning ([Appendix D](#appendix-user-requests)).

### Anticipating a scheduled change: a comparison

On 24 November, the room was within 0.1°C of 20°C at the scheduled rise. On 7 December, after an almost equally cold night, the on/off thermostat took about 75 minutes to get there.

<figure class="hs-wide">
  <a href="{{ '/assets/residential-heating/morning-traces.svg' | relative_url }}"><img src="{{ '/assets/residential-heating/morning-traces.svg' | relative_url }}" alt="The on/off controller enables heating at its 06:00 target rise with a fixed 70°C flow target; the DRL policy enables heating from 02:30, before its 07:00 rise, and raises the flow target in steps." loading="lazy" decoding="async"></a>
  <figcaption>Mean outdoor temperature from midnight to 07:00 was 1.5°C on 7 December and 1.6°C on 24 November. Shading marks heating requests.</figcaption>
</figure>

On 7 December, the thermostat waited until 06:00, then requested 70°C water. The room started at 18.43°C and overshot to 20.38°C by 07:50. On 24 November, the learned controller started at 02:30 and raised the water target gradually from 47°C to 65°C by 07:00.

### More examples of morning anticipation

On four consecutive mornings, the controller started heating 3.5 to 4.5 hours before the scheduled rise. The room was still 0.7 to 1.3°C above the night target, so the controller wasn't simply maintaining 18°C.

<figure class="hs-wide">
  <a href="{{ '/assets/residential-heating/anticipation-mornings.svg' | relative_url }}"><img src="{{ '/assets/residential-heating/anticipation-mornings.svg' | relative_url }}" alt="Three consecutive DRL-policy mornings: each preheat starts about four hours before the 07:00 rise, heating stays enabled through the rise, and the flow target steps up gradually from 47 degrees." loading="lazy" decoding="async"></a>
  <figcaption>25-27 November, DRL policy. Top: room temperature and target; shading spans the first heating request to the 07:00 rise (dotted). Bottom: policy flow target; shading shows the policy's heating-enable decision.</figcaption>
</figure>

<div class="hs-table" markdown="1" role="region" aria-label="DRL-policy morning preheat" tabindex="0">

| Morning | Mean outdoor | Preheat start | Lead | Room at start | Room at 07:00 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 24 November | 1.8°C | 02:30 | 4.5 h | 18.74°C | 19.93°C |
| 25 November | 3.4°C | 02:45 | 4.25 h | 18.89°C | 20.05°C |
| 26 November | 3.6°C | 03:30 | 3.5 h | 19.25°C | 20.40°C |
| 27 November | 2.5°C | 02:45 | 4.25 h | 18.93°C | 20.17°C |

</div>

The mildest morning, 26 November, saw both the latest start and the largest overshoot (+0.4°C). Even with a later start, the controller supplied more heat than needed.

The policy also raises the flow target gently. It starts at 47°C and steps to 58°C over 3-4 hours. Measured flow stays at or below 54°C and returns average about 40°C while firing, well inside the condensing range. This is consistent with the reward's gas-input term, which favors low flow temperatures.

### Analyzing temperature distributions

The room spent **13.8% of the time more than 0.1°C below target** with the learned controller, compared with **22.3%** under on/off control. The learned controller faced colder weather, but the average requested temperature was also lower. In the second DRL stage, on the baseline's schedule but in milder weather, this share fell to **7.2%**.

<figure class="hs-wide">
  <a href="{{ '/assets/residential-heating/daily-comfort.svg' | relative_url }}"><img src="{{ '/assets/residential-heating/daily-comfort.svg' | relative_url }}" alt="Daily deficit distributions and time below comfort tolerance from 23 November to 12 December, with off-schedule change times and counts for every day." loading="lazy" decoding="async"></a>
  <figcaption>DRL policy (blue) and on/off baseline with a 70°C flow target (grey). Top: letter-value distributions conditional on <em>T &lt; S</em>; zero-deficit samples are omitted. Middle: fraction of all valid samples below <em>S - 0.1 K</em>, showing discomfort frequency. Bottom: daily off-schedule counts above the rule and observed local times below it. Diamonds mark inferred manual candidates; circles mark the 14 confirmed manual changes. The light-grey band marks the transition day, excluded from stage summaries.</figcaption>
</figure>

<div class="hs-table" markdown="1" role="region" aria-label="Measured comfort by control stage" tabindex="0">

| Measured stage | Days | Mean outdoor | Mean target | Raw deficit, K·h/day | Time below target - 0.1 K | Off-schedule changes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| DRL policy, 23 November - 1 December | 9 | 4.3°C | 19.35°C | 1.53 | 13.8% | 18, on 8 days |
| On/off baseline, 3-12 December | 9 | 6.9°C | 19.78°C | 2.07 | 22.3% | 14, on 9 days |
| DRL policy, 13-27 December | 15 | 9.2°C | 19.05°C | 0.72 | 7.2% | 21, on 13 days |
| DRL policy, both stages | 24 | 7.4°C | 19.16°C | 1.02 | 9.6% | 39, on 21 days |

</div>

Over both DRL stages, the mean daily deficit is 51% lower than under on/off control. A Mann-Whitney test on daily deficits gives $$p < 0.01$$. The second stage includes a 24-hour absence, during which the room stayed above setback target.

Morning recovery explains part of the gap. The on/off thermostat took 24 to 74 minutes to bring the room within 0.1°C of the new target. With the learned controller, the room was already warm enough at 07:00 every morning after the first day. In the second stage, with the same 06:00 rise as the baseline, it was on time on all 14 mornings with a scheduled rise, with a median of 0.5°C above target at 06:00.

Daytime requests for 21°C were the most common unscheduled change. The daily deficit therefore reflects both how well each controller anticipated the morning rise and how quickly it responded to our requests.

### Heating energy benchmark

Did warmer mornings cost us more gas? Over both DRL stages, I estimated that the learned controller used **9.3% less gas for heating** after adjusting for weather: 5.5% less in the first stage and 12.5% less in the second.

I used the on/off days to estimate how much energy the thermostat would have used under each DRL day's weather. 

<div class="hs-table" markdown="1" role="region" aria-label="Weather-adjusted energy results" tabindex="0">

| DRL policy vs adjusted on/off baseline | First stage | Second stage | Both stages |
| --- | ---: | ---: | ---: |
| Boiler heating register, kWh-eq. | +32.3 ± 62.4 (+5.7%) | −20.8 ± 93.3 (−3.0%) | +11.5 ± 121.1 (+0.9%) |
| Metered gas allocated to heating, kWh | −39.3 ± 137.8 (−5.5%) | −105.6 ± 187.5 (−12.5%) | −144.9 ± 253.8 (−9.3%) |

</div>

The first stage has nine days for both indicators; the second has 15 register days and 14 gas days. The second stage includes the 24-25 December absence: on the 24 December gas day, heating used 11.6 kWh, 44 kWh below the adjusted baseline, about 40% of that stage's gas difference. One second-stage day, 15 December, was milder than any baseline day, so its estimate is an extrapolation.

Why do the estimates point in opposite directions in the first stage? The boiler register estimates heat delivered, while the gas meter records fuel burned, including losses. To separate space heating from hot water, I used each one's share of the boiler's register readings.

<figure class="hs-wide">
  <a href="{{ '/assets/residential-heating/energy-benchmark.svg' | relative_url }}"><img src="{{ '/assets/residential-heating/energy-benchmark.svg' | relative_url }}" alt="Heating register and allocated utility gas against daily heating degree-days for DRL-policy and on/off baseline days, with on/off fits. The DRL-stage gas-to-register ratio stays between 1.13 and 1.16, while the eight baseline gas days reach 1.20-1.33." loading="lazy" decoding="async"></a>
  <figcaption>First DRL stage and on/off baseline. (a) Boiler register and (b) heating gas by heating degree-days (base 18°C). Dashed lines show the on/off estimates, with 95% daily prediction intervals. (c) Metered gas per unit of registered energy, including hot water.</figcaption>
</figure>

The boiler burned less gas per unit of registered energy on every first-stage DRL day than on any baseline day. One possible explanation is that preheating increased heat demand, but lower water temperatures helped the boiler condense more efficiently. In the milder second stage, the ratio was higher (median 1.20, range 1.16-1.34), though still below the baseline's (median 1.31). A longer trial would help establish whether that translated into gas savings.

[Appendix E](#appendix-energy-methods) details the weather adjustment and gas allocation. [Appendix F](#appendix-gas-day-alignment) explains how I aligned the meter and boiler readings.

### Comparison with last winter {#comparison-with-last-winter}

Last winter, the Siemens REV24 ran the heating as a scheduled on/off controller. Only daily utility gas is available for that period, without boiler registers or indoor temperatures. I fitted the same degree-day model on last winter's 78 gas days from 15 November 2025 to 31 January 2026 ($$a=22.8$$ kWh/day, $$b=4.69$$ kWh per K·day, $$R^2=0.76$$, CVRMSE 12.2%), then predicted each stage of this winter under its own weather. Without registers, I assumed a 10% hot-water share for both winters; summer gas, which only heats water, suggests about 6%. The share scales absolute values but doesn't change the percentages below.

<div class="hs-table" markdown="1" role="region" aria-label="Heating gas compared with last winter" tabindex="0">

| This winter's stage | Gas days | Mean outdoor | Heating gas vs last winter, same weather |
| --- | ---: | ---: | ---: |
| DRL policy, first stage | 9 | 4.4°C | **−13.9 ± 8.8%** |
| DRL policy, second stage | 14 | 9.2°C | **−17.1 ± 10.2%** |
| DRL policy, both stages | 23 | 7.3°C | **−15.6 ± 7.0%** |

</div>

Intervals are 95% prediction intervals for each stage total, widened for day-to-day correlation of the model residuals; bold values exclude zero. Both DRL stages used significantly less heating gas than last winter under the same weather.

This winter's on/off stage also used 6.6% ± 10.8% less, a difference that isn't significant. This part of the gap probably reflects changes other than the controller, such as occupancy, targets or flow temperature, none of which were logged last winter. Fitting last winter's model on other windows (October-March, November-February, December-February) moves the pooled DRL difference to between −9.3% and −13.0%, but the gap between the DRL and on/off stages stays at about 9 points. This is consistent with the in-season estimate of −9.3%.

## Towards heat pumps control optimization

With a condensing boiler, lower flow temperatures improve efficiency through better condensing, a gain of a few percent. With a heat pump, the effect is much larger: the coefficient of performance (COP) rises as the temperature lift between outdoor air and water falls. Water temperature is regularly cited as a key factor of heat-pump field performance ([ADEME, 2025](https://librairie.ademe.fr/batiment/8617-10417-mesure-des-performances-de-100-pac-air-eau-et-eau-eau-installees-en-maisons-individuelles.html)). The same anticipation principle applies, with a surrogate model that includes heat-pump physics.

This section is a simulated extrapolation: no heat pump was physically installed. It checks whether the same pipeline (calibrate, train, evaluate) learns the dynamics of a different class of heating plant with little manual work.

### Air-to-water heat pump transposition

<figure class="hs-wide">
  <a href="{{ '/assets/residential-heating/hp-loop.svg' | relative_url }}"><img src="{{ '/assets/residential-heating/hp-loop.svg' | relative_url }}" alt="Simplified hot-water loop: the condensing gas boiler is replaced by an air-to-water heat pump followed by an electric backup; pump, emitter and zone are unchanged in structure." loading="lazy" decoding="async"></a>
  <figcaption>Only the supply side changes. The heat pump and the backup share one branch and one water target; the backup tops up whatever the heat pump cannot deliver.</figcaption>
</figure>

The single-zone surrogate is regenerated from a heat-pump template. The boiler is replaced by an air-to-water heat pump followed, on the same branch, by an electric backup heater. Pump, emitter, zone and schedules keep their structure.

Heat-pump performance follows the EnergyPlus EIR (electric input to output ratio) formulation with linear modifier curves:

$$
\dot Q_{\max}=\dot Q_{\mathrm{ref}}\,f_Q(T_w,T_o),\qquad
\mathrm{COP}=\frac{\mathrm{COP}_{\mathrm{ref}}}{f_{\mathrm{EIR}}(T_w,T_o)},\qquad
P_{\mathrm{HP}}=\frac{\dot Q_{\mathrm{HP}}}{\mathrm{COP}}
$$

$$
f_Q=1.035-0.005\,T_w+0.02\,T_o,\qquad
f_{\mathrm{EIR}}=0.265+0.025\,T_w-0.02\,T_o
$$

Here, $$T_w$$ is the leaving-water temperature (°C), bounded to 25-55°C in the curves, and $$T_o$$ the outdoor air temperature (°C), bounded to -15-20°C. $$\dot Q_{\mathrm{HP}}\leq\dot Q_{\max}$$ is the heat delivered by the heat pump (W) and $$P_{\mathrm{HP}}$$ its electric input (W). The rating point is $$\dot Q_{\mathrm{ref}}=2.26$$ kW and $$\mathrm{COP}_{\mathrm{ref}}=4$$ at 7°C air and 35°C water. Efficiency is independent of part load above the minimum part-load ratio of 0.25. The backup converts electricity to heat one-to-one: its electric input $$P_{\mathrm{bk}}$$ equals its delivered heat $$\dot Q_{\mathrm{bk}}\leq1.70$$ kW.

Heat-pump curves expose the lever a policy can learn to use: at 7°C outdoors, raising the water target from 35 to 55°C lowers COP from 4.0 to 2.7 and capacity from 2.26 to 2.04 kW. At -5°C and 55°C, the heat pump delivers at most 1.49 kW at COP 2.3; the backup covers the rest.

Equipment sizing comes from nameplate-type data and stays fixed: an 8 kW heat pump and a 6 kW backup for the whole house, scaled by the surrogate's share of the house (0.283).

Three rule-based baselines are developed and used, reflecting common practices in dimensioning and control: a fixed 55°C water target or an outdoor-air reset curve, with or without a night setback. The case tests whether the policy learns to balance comfort and efficiency by raising heat-pump COP, and compares it with the baselines.

The changes from the gas configuration are few:

| Item | Gas boiler | Heat pump |
| --- | --- | --- |
| Supply equipment | Condensing boiler | Heat pump and electric backup, in series |
| Calibration template | Boiler plant | Heat-pump plant |
| Water-target action range | 40-70°C | 30-65°C |
| Energy term in the reward | Gas input | Heating electricity, $$P_{\mathrm{HP},t}+P_{\mathrm{bk},t}$$ |
| Observations, other reward terms, network, training settings | Reference | Unchanged |

### Recalibration against indoor temperature

The heat-pump model matched the recorded room temperatures almost as closely as the boiler model. I used the same calibration week, parameter ranges, room targets and water temperature schedule.

<figure class="hs-wide">
  <a href="{{ '/assets/residential-heating/hp-twin-fit.svg' | relative_url }}"><img src="{{ '/assets/residential-heating/hp-twin-fit.svg' | relative_url }}" alt="Measured room temperature over seven days with the heat-pump and gas-boiler twins, which nearly overlap." loading="lazy" decoding="async"></a>
  <figcaption>Best heat-pump trial rerun from the saved model, with the earlier gas-boiler twin for reference. Both are in-sample fits on the same week.</figcaption>
</figure>

| Calibration | Gas-boiler twin | Heat-pump twin |
| --- | ---: | ---: |
| RMSE | 0.299°C | 0.298°C |
| CVRMSE / NMBE | 1.489% / -0.386% | 1.488% / -0.393% |
| Exterior-wall resistance, m² K/W | 5.00 | 3.50 |
| Window U-value, W/(m² K) | 2.60 | 2.30 |
| Nominal infiltration, air changes/h | 1.40 | 1.00 |
| Equivalent emitter capacity, kW | 3.90 | 3.60 |

Different parameters gave similar fits: lower infiltration and higher internal gains offset lower envelope resistances.

### Annual heat-pump evaluation

In simulation, the learned controller used **22.1% to 36.5% less heating electricity** than the three rule-based controllers. It came close to the comfort of keeping the house at 21°C all night, though only that baseline eliminated the temperature deficit entirely.

I reused the boiler training setup and the same 2025 weather. I assessed comfort against the 18/21°C schedule for all four controllers.

<div class="hs-table" markdown="1" role="region" aria-label="Heat-pump controllers compared" tabindex="0">

| Controller | Thermostat schedule | Water target |
| --- | --- | --- |
| Setback + 55°C | 18/21°C | Fixed, 55°C |
| Setback + reset | 18/21°C | Outdoor reset, 55-35°C |
| Constant + reset | 21°C day and night | Outdoor reset, 55-35°C |
| DRL policy | 18/21°C, anticipated | Policy-decided, 30-65°C |

</div>

Outdoor reset lowers the water target linearly from 55°C at 0°C outdoors to 35°C at 16°C, holding it constant beyond those limits. I discarded lower curves because they noticeably reduced comfort.

<div class="hs-table" markdown="1" role="region" aria-label="Annual simulated heat-pump performance" tabindex="0">

| Annual single-zone simulation | Setback + 55°C | Setback + reset | Constant + reset | DRL policy |
| --- | ---: | ---: | ---: | ---: |
| ***Electricity*** | | | | |
| Heating electricity, kWh | 2157 | 1758 | 1931 | **1369** |
| Heat-pump electricity, kWh | 1610 | 1409 | 1727 | 1256 |
| Backup electricity, kWh | 547 | 349 | 204 | 114 |
| Backup share of heating electricity | 25.4% | 19.8% | 10.6% | 8.3% |
| ***Heat and efficiency*** | | | | |
| Delivered heat, kWh | 4855 | 4805 | 5432 | 4818 |
| Median water target while the heat pump runs | 55°C | 41°C | 43°C | 36°C |
| Annual heat-pump COP | 2.68 | 3.16 | 3.03 | **3.75** |
| Annual system COP, backup included | 2.25 | 2.73 | 2.81 | **3.52** |
| Backup operating time, h | 937 | 656 | 459 | 118 |
| ***Comfort, 18/21°C target*** | | | | |
| Deficit beyond 0.1 K, K·h | 763.2 | 854.5 | 0.0 | 32.3 |
| Mean deficit at 06:00, K | 1.378 | 1.378 | 0.000 | 0.214 |

</div>

Against both setback baselines, the controller delivered almost the same amount of heat. The electricity savings came mainly from higher efficiency and less use of the electric backup.

<div class="hs-table" markdown="1" role="region" aria-label="DRL policy relative to each heat-pump baseline" tabindex="0">

| DRL policy relative to | Setback + 55°C | Setback + reset | Constant + reset |
| --- | ---: | ---: | ---: |
| Heating electricity | **-36.5%** | **-22.1%** | **-29.1%** |
| Heat-pump electricity | -22.0% | -10.9% | -27.3% |
| Backup electricity | -79.2% | -67.5% | -44.5% |
| Delivered heat | -0.8% | +0.3% | -11.3% |
| Annual heat-pump COP | +40.0% | +18.5% | +23.8% |
| Annual system COP | +56.4% | +28.7% | +25.1% |
| Deficit beyond 0.1 K, K·h | -731.0 | -822.2 | +32.3 |

</div>

The controller let the house cool a little, then reheated it gradually. From November to March, the median nightly minimum was 20.3°C, even though the schedule allowed the room to cool to 18°C.

[Appendix G](#appendix-hp-analysis) breaks down the savings by heat demand, efficiency and time of day.

### Anticipation and backup avoidance: examples

Starting early almost eliminated the need for backup on 9 January. On the colder morning of 14 January, both controllers still needed it.

<figure class="hs-wide">
  <a href="{{ '/assets/residential-heating/hp-backup-days.svg' | relative_url }}"><img src="{{ '/assets/residential-heating/hp-backup-days.svg' | relative_url }}" alt="Room temperature and stacked heat-pump and backup electric power for the baseline and DRL policy on 14 and 9 January 2025." loading="lazy" decoding="async"></a>
  <figcaption>Backup electricity, learned controller vs <em>Setback + 55°C</em>: 6.3 vs 10.4 kWh on 14 January (mean −2.0°C) and 0.2 vs 4.0 kWh on 9 January (mean 3.2°C).</figcaption>
</figure>

On cold days, the policy sometimes selects water targets above 55°C, almost always with the backup on: 46 h over the year, at a mean outdoor temperature of -1.9°C. Note that the curves are bounded at 55°C, so the model does not penalize COP further above that value; this is one of the model's limits, along with generic linear curves and no defrost penalty.

### What transfers to heat pumps

- **Equipment dynamics are learnable across plant types.** The same observations, reward structure and training settings produced plant-specific behavior (low water temperature, shallow setback, backup avoidance) without plant-specific rules.
- **Manual adaptation is small.** Model template swap and action range adaptation are the main changes.
- **Sizing parameters are retrievable, then fixed.** Heat-pump and backup capacities, rating COP and the number and type of emitters come from nameplates or installer documents. Calibration then adjusts only envelope and emitter equivalents, so learning stays bound to a plausible model of the actual installation.

## Discussion and future work

What started as a replacement for my home thermostat became an experiment in how far a learned controller could go with limited instrumentation, a simplified physical model and a relatively short measurement history.

A controller trained entirely in simulation is now operating my heating system. It anticipates our morning routine, responds to changes in our preferences and runs locally on the thermostat. My family wants to keep it.

The next challenge is repeatability. How much information is really needed to characterize a new installation? How much manual intervention can be eliminated? And how consistently can these results be reproduced across different homes and heating systems?

These are the questions I would like to investigate next, particularly through experiments on additional installations.

### Experiment summary

- **Thermal model.** A single-zone surrogate calibrated on one week of measurements reproduces room temperature with 0.30°C RMSE.
- **Simulation.** Over a held-out year, the DRL policy uses 9.3% less gas than a reactive setback baseline at 65°C flow and reduces the deficit beyond 0.1 K from 572 to 34 K·h.
- **Field comfort.** Over 24 days in two stages, against nine on/off days, the DRL policy reduces the mean daily deficit by 51% (1.02 vs 2.07 K·h/day) and the time below target - 0.1 K from 22.3% to 9.6%. It meets the scheduled morning rise on time on 22 of 23 mornings, where the on/off controller needs 24-74 min every morning.
- **Field energy.** Pooled over both stages, the weather-adjusted estimates point to 0.9% more registered heat and 9.3% less gas for heating. Neither difference is statistically significant.
- **Previous winter.** Under the same weather, the DRL policy used 15.6% less heating gas than last winter's thermostat, a significant difference; this winter's on/off stage was 6.6% lower, so part of the gap isn't due to the controller.
- **Heat pump (simulation).** With the same pipeline, the policy reduces annual heating electricity by 22.1-36.5% against three rule-based controllers, mainly through lower water targets and less backup use.

The field comparison has limits. The stages are sequential, so weather, occupancy and manual changes differ; the first DRL stage also had a later morning rise (07:00 vs 06:00), a difference the second stage removes. Gas is metered for the whole household and allocated to heating with register fractions. Alternating the controllers over several weeks would narrow the energy intervals.

### What the house's occupants experienced

The occupants' main feedback concerns the morning: with the DRL policy, the room is at target when they get up. They also found the house comfortable throughout the day, with fewer "hot then cold" sensations.

The logs are consistent with this. Consider daytime periods (08:00-22:00) with a steady target of at least 19°C, excluding the first two hours after any target change. Under the first DRL stage, the median daily range of room temperature minus target is 0.72 K, against 0.95 K under the on/off baseline. The room exceeds the target by more than 0.3 K during 8% of these samples under the DRL policy and 26% under on/off control, while the time more than 0.3 K below target is similar (7% and 6%). With a 70°C flow, the radiators keep releasing heat after the burner stops, so the room overshoots before cooling down; lower flow targets deliver heat more gradually. The baseline covers nine days, milder on average, so these figures are indicative.

After discussing whether to revert to basic on/off control for the rest of the winter, all occupants agreed that the DRL policy was preferable.

### How is this scalable to multiple households?

There are two main bottlenecks to scaling this approach to multiple households.

First, the surrogate model and agent training process are specific to the building and heating plant. The surrogate model is calibrated to the building's thermal response, and the agent is trained on that model. This means that for each new household, a new calibration and training process would be required.
However, similar buildings with similar heating systems could potentially share a surrogate model and agent, reducing the need for individual calibration and training.

Second, communication protocols and interfaces vary widely across heating systems. The current implementation communicates with the boiler over eBUS, whose message sets are manufacturer-specific and largely undocumented, and many boilers and heat pumps use other interfaces. Scaling to multiple households would require a more universal interface, or a set of adapters for different boiler and heat-pump models.

### Integration with other energy systems and signals

The control problem has three parts: what the policy observes, what it acts on, and what the reward penalizes. Most external signals extend one of these parts and leave the calibration and training pipeline unchanged. The building's thermal mass then acts as storage: heat can be shifted by a few hours at a limited comfort cost, as the morning preheats already show.

<div class="hs-table" markdown="1" role="region" aria-label="Integration of external signals" tabindex="0">

| Signal or system | Added observation | Reward term or constraint | Expected effect |
| --- | --- | --- | --- |
| Time-varying energy prices | Price forecast | Energy term weighted by price | Heating shifted towards low-price hours |
| Demand-response events | Event window and requested reduction | Penalty or power cap during the event | Load reduction with a bounded comfort impact |
| Solar PV | Production forecast | Self-consumed electricity valued at the export price | PV surplus stored as heat |
| EV charging, home battery | Planned charging, state of charge | Shared limit on household power | Coordinated loads under the subscribed power limit |

</div>

These extensions are compatible with the current pipeline. The surrogate model can be extended to include solar gains, battery state and EV charging, and the policy can be trained to anticipate these signals.

## References

<div class="hs-references" markdown="1">

| Source | Use in this case study |
| --- | --- |
| [SDES - Consommation d'énergie par usage du résidentiel](https://www.statistiques.developpement-durable.gouv.fr/consommation-denergie-par-usage-du-residentiel), [SDES - Chiffres clés de l'énergie](https://www.statistiques.developpement-durable.gouv.fr/chiffres-cles-de-lenergie-edition-2024) | Share of heating in residential and national final energy consumption. |
| [BDNB](https://bdnb.io/), [IGN LiDAR HD](https://geoservices.ign.fr/lidarhd), [BatExplore](https://batexplore.fr/) | Building attributes and geometric context. |
| [EnergyPlus](https://energyplus.net/) and [OpenStudio](https://openstudio.net/) | Physical simulation and model generation. |
| [Ray RLlib](https://docs.ray.io/en/latest/rllib/) | Reinforcement learning training. |
| [ERA5](https://www.ecmwf.int/en/forecasts/dataset/ecmwf-reanalysis-v5), [CAMS](https://atmosphere.copernicus.eu/), [Xweather](https://www.xweather.com/) | Annual 2025 evaluation weather and the shorter 2026 weather series. |
| [SHT45 breakout specifications](https://www.adafruit.com/product/5665), [eBUS C6 documentation](https://adapter.ebusd.eu/v5-c6/index.en.html) | Sensor typical accuracy and isolated boiler communication. |
| [Regulation (EU) 2017/459, Art. 3(16)](https://eur-lex.europa.eu/eli/reg/2017/459/oj), [TotalEnergies - Suivi de consommation Gazpar](https://www.totalenergies.fr/particuliers/gaz/compteur-gazpar/suivi-consommation-gazpar) | Gas-day definition and 06:00 daily meter reading used to align utility gas with boiler registers. |
| [IPMVP / Efficiency Valuation Organization](https://evo-world.org/en/products-services-mainmenu-en/protocols/ipmvp) | Adjusted-baseline measurement-and-verification framework. |
| [AWS G6 specifications](https://aws.amazon.com/ec2/instance-types/g6/), [NVIDIA L4](https://www.nvidia.com/en-us/data-center/l4/) | Instance configuration and GPU power envelope. |
| [ADEME - Mesure des performances de 100 PAC air/eau et eau/eau installées en maisons individuelles](https://librairie.ademe.fr/batiment/8617-10417-mesure-des-performances-de-100-pac-air-eau-et-eau-eau-installees-en-maisons-individuelles.html) | Heat pump performance and COP optimization. |


</div>

## Appendices

### Appendix A: Experiment compute footprint {#appendix-compute-footprint}

The policy training used an AWS instance of type g6.16xlarge: 64 vCPUs, 256 GiB RAM and one NVIDIA L4 with 24 GB GPU memory. The L4's 72 W power envelope is not the whole instance's power: parallel building simulations also use CPU and memory.

Without power telemetry, a transparent estimate is:

$$
E_{\mathrm{DC}}=t_{\mathrm{run}}P_{\mathrm{IT}}\mathrm{PUE}
$$

Here, $$t_{\mathrm{run}}$$ is training duration (h), $$P_{\mathrm{IT}}$$ the allocated IT power (kW), PUE the dimensionless data-centre power-usage effectiveness, $$E_{\mathrm{DC}}$$ the attributed facility energy (kWh). For a ~2.5 hour allowance, I assume 0.3-0.6 kW of allocated IT power and PUE 1.2, giving 0.9-1.8 kWh. This must be multiplied by the number of training runs, which was 2 in this case (boiler and heat pump). The total is therefore 1.8-3.6 kWh.

The custom thermostat's main consumer is the Compute Module 5, then the touchscreen. Based on idle readings, I assume an average draw of 2.5W, about 22kWh per year.

This estimate excludes:
- energy used for envelope printing and custom carrier board provisioning, as well as other manufacturing and shipping emissions. These are non-recurring, one-time costs, but they are not negligible. The custom thermostat is a prototype, and a production version should have both lower runtime power draw and lower manufacturing emissions.
- calibration which was performed on a local workstation. Each run took 15 minutes, using 10 CPUs. This is a negligible contribution to the study emissions.

No boiler was harmed in this study.

### Appendix B: Local operation and data privacy {#appendix-privacy}

The policy and indoor logs stay on the local device; control does not require uploading household telemetry. The control path makes outbound requests to a weather API. Utility data were retrieved separately for this analysis and play no role in heating decisions.

A street address was needed only for initial building lookup. Approximate location is sufficient for weather, although those requests disclose the chosen location to the provider.

While only an experiment, further work will explore privacy and security in a production deployment. This is an essential step, the control system must be trusted to operate safely and securely in a private home.

### Appendix C: Field experiment schedule {#appendix-deployment-schedule}

Between 16 and 22 November, the policy was deployed for technical tests (packaging, scheduling, boiler-command refresh and fallbacks). The DRL policy then controlled heating from 23 November to 1 December. On 2 December, both control types were used; that transition day is excluded. The on/off baseline then ran from 3 to 12 December, with a fixed 70°C flow target. One baseline day, 6 December, is treated as an outlier and excluded from all benchmarks: we had a lot of people in the house, gains from occupancy were atypical. The learned controller resumed on 12 December at 21:55; the second DRL stage starts on 13 December. It includes a 24-hour absence, with the target at 12°C from 24 December 16:00 to 25 December 16:00, which is kept in all benchmarks.

<div class="hs-table" markdown="1" role="region" aria-label="Field experiment stages" tabindex="0">

| Stage | Period | Use |
| --- | --- | --- |
| Technical deployment tests | 16-22 November | Excluded |
| DRL policy | 23 November - 1 December | Benchmarks (9 days) |
| Transition | 2 December | Excluded |
| On/off baseline, 70°C flow | 3-12 December | Benchmarks (9 days) |
| DRL policy | 13-27 December | Benchmarks (15 days) |

</div>

The routine schedule differs between the first two benchmark stages. The first DRL stage uses a 07:00 rise to 20°C, and the on/off baseline a 06:00 rise; the earlier rise compensates for the baseline's lack of anticipation and limits occupant complaints. The second DRL stage keeps the 06:00 rise. All stages set back to 18°C from 22:00.

### Appendix D: Responding to user requests, an example {#appendix-user-requests}

<figure class="hs-wide">
  <a href="{{ '/assets/residential-heating/user-changes.svg' | relative_url }}"><img src="{{ '/assets/residential-heating/user-changes.svg' | relative_url }}" alt="On 25 November the controller anticipates a scheduled morning rise, then responds to a manual increase to 21 degrees and a later decrease to 20 degrees." loading="lazy" decoding="async"></a>
  <figcaption>First logged target changes: scheduled rise at 07:00, manual increase at 11:44 and manual decrease at 21:09. Green shading indicates a heating request.</figcaption>
</figure>

On 25 November, the room is at about 20.0°C when an occupant raises the target to 21°C at 11:44. The policy-decided flow target then rises from 47°C to 65°C. At 21:09, the occupant lowers the target to 20°C; the room is already above it, so the controller does not request heat.

The same policy therefore handles both scheduled and manual changes.

### Appendix E: Measuring heating energy and adjusting for weather {#appendix-energy-methods}

The [heating energy benchmark](#heating-energy-benchmark) reports observed energy minus the adjusted baseline. The savings formula below uses the opposite sign: positive values mean lower consumption.

#### Weather normalization

Each day is normalized by its heating degree-days, base 18°C, in K·day:

$$
\mathrm{HDD}_{18,d}=\frac{1}{24\ \mathrm{h}}\int_{\mathrm{day}\ d}
\max\bigl(18\ ^{\circ}\mathrm{C}-T_o(t),0\ \mathrm{K}\bigr)\,dt.
$$

Here, $$T_o(t)$$ is the outdoor temperature (°C) and $$t$$ local clock time in hours over day $$d$$. Heating degree-days depend on weather alone, so anticipation, overshoot and undershoot remain part of each controller's outcome; energy results are read together with the comfort metrics above.

Following the adjusted-baseline logic of [IPMVP](https://evo-world.org/en/products-services-mainmenu-en/protocols/ipmvp), an ordinary least-squares (OLS) model fitted on on/off days predicts what on/off control would have used under each DRL day's weather:

$$
\widehat E^{base}_{d}=a+b\,\mathrm{HDD}_{18,d},
\qquad
\widehat{\mathrm{Savings}}=\sum_{d\in\mathcal{R}}
\left(\widehat E^{base}_{d}-E^{obs}_{d}\right).
$$

Here, $$a$$ (kWh/day) and $$b$$ (kWh per K·day) are the fitted intercept and slope, $$E^{obs}_{d}$$ is the observed daily energy (kWh) and $$\mathcal{R}$$ the set of DRL-policy days. Half-widths are aggregate 95% OLS prediction intervals under independent errors. Tables also report period intensities, $$\sum_d E_d/\sum_d \mathrm{HDD}_{18,d}$$.

#### Benchmark 1: boiler heating register

Let $$\Delta M_{H,d}$$ and $$\Delta M_{\mathrm{DHW},d}$$ be the daily increases in the boiler's cumulative heating and DHW registers, in native units. The heating-register energy is:

$$
E_{\mathrm{reg},d}=\kappa\,\Delta M_{H,d},
\qquad \kappa=10^{-5}\ \mathrm{kWh\ per\ unit}.
$$

The scale $$\kappa$$ is inferred, not documented, so $$E_{\mathrm{reg},d}$$ is reported in kWh-equivalent (kWh-eq.) per local calendar day.

<div class="hs-table" markdown="1" role="region" aria-label="Boiler heating-register normalization" tabindex="0">

| Register days | Days | Mean outdoor | Heating register | HDD18, K·day | kWh-eq. per HDD18 |
| --- | ---: | ---: | ---: | ---: | ---: |
| DRL policy, first stage | 9 | 4.3°C | 603.6 kWh-eq. | 123.5 | 4.89 |
| On/off baseline | 9 | 6.9°C | 486.6 kWh-eq. | 100.0 | 4.87 |
| DRL policy, second stage | 15 | 9.2°C | 662.9 kWh-eq. | 131.3 | 5.05 |

</div>

The on/off fit gives $$a=14.0$$ kWh-eq./day and $$b=3.61$$ kWh-eq. per K·day ($$R^2=0.86$$, CVRMSE 10.0%). Under the first-stage DRL days' weather, it predicts 571.3 kWh-eq., against 603.6 kWh-eq. observed: +32.3 ± 62.4 kWh-eq. (+5.7%) for the DRL policy. For the second stage, it predicts 683.7 kWh-eq., against 662.9 kWh-eq. observed: −20.8 ± 93.3 kWh-eq. (−3.0%). The [largest residual](#appendix-register-residual) occurred on 9 December.

Besides the register's own bias (Benchmark 2), two factors can raise the register under the DRL policy:

- **Night preheating.** The DRL policy starts heating between 02:30 and 03:40, while the 18°C night target is active. From 24 November, heat delivered before the 07:00 target rise is 17-22 kWh-eq. per day, 24-35% of the daily register. The on/off controller delivers none before its 06:00 rise and leaves the room below target instead ([Anticipating a scheduled change](#anticipating-a-scheduled-change-a-comparison)).
- **Single measurement point.** At 70°C flow, the measured room reaches its target quickly and the burner stops, possibly before other rooms are warm. Longer, lower-temperature firing heats the house more evenly, which raises total heat loss for the same measured temperature.

#### Benchmark 2: utility gas

The utility meter measures the fuel burned, including losses the register does not see: reduced condensing at high return temperature, ignition and purge cycles, standby losses and short cycling. Daily utility gas $$E_{\mathrm{gas},d}$$ (kWh) covers heating and DHW; the register increments split it:

$$
f_{H,d}=\frac{\Delta M_{H,d}}{\Delta M_{H,d}+\Delta M_{\mathrm{DHW},d}},
\qquad
E_{H,d}=E_{\mathrm{gas},d}\,f_{H,d}.
$$

Here, $$E_{H,d}$$ is the allocated heating gas (kWh); the register scale cancels in the ratio. All quantities use the utility's 06:00-06:00 gas day ([Appendix F](#appendix-gas-day-alignment)).

<div class="hs-table" markdown="1" role="region" aria-label="Measured heating-gas normalization" tabindex="0">

| Gas days | Days | Mean outdoor | HDD18, K·day | Allocated heating gas | kWh per HDD18 | DHW share |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| DRL policy, first stage | 9 | 4.4°C | 122.7 | 680.7 kWh | **5.55** | 8.9% |
| On/off baseline | 8 | 7.1°C | 87.1 | 550.7 kWh | **6.32** | 10.2% |
| DRL policy, second stage | 14 | 9.2°C | 122.9 | 738.0 kWh | **6.00** | 10.6% |

</div>

Gas values from 21 to 26 December are read from the supplier's customer portal. The on/off fit gives $$a=24.5$$ kWh/day and $$b=4.07$$ kWh per K·day ($$R^2=0.66$$, CVRMSE 15.9%). All first-stage DRL gas days (11.6-15.7 HDD18) lie within the baseline range (7.1-17.0 HDD18); one second-stage day, 15 December (6.4 HDD18), lies below it. Under the first stage's weather, the fit predicts 720.1 kWh, against 680.7 kWh observed: -39.3 ± 137.8 kWh (-5.5%) for the DRL policy. For the second stage, it predicts 843.6 kWh, against 738.0 kWh observed: -105.6 ± 187.5 kWh (-12.5%), of which -43.7 kWh on the 24 December gas day.

The meter-to-register relationship differs between stages. The gas-to-register ratio is 1.20-1.35 (median 1.31) on baseline gas days, against 1.13-1.16 (median 1.14) in the first DRL stage: 15% more gas per unit of register energy at the medians, consistent with reduced condensing at 70°C flow. On the meter, the +5.7% register gap of Benchmark 1 becomes -5.5%. DHW shares overlap (7.9-13.6% vs 5.9-12.9%) and do not explain the difference. In the second DRL stage, the ratio is 1.16-1.34 (median 1.20).

#### Largest register residual {#appendix-register-residual}

In [Benchmark 1](#benchmark-1-boiler-heating-register), the largest residual of the on/off fit is 9 December (+10.3 kWh-eq.). It was the first mild day after two cold ones and also windy (2.3 m/s mean, against 0.5-1.4 m/s on the other baseline days except 10 December); a degree-day model captures neither stored-heat recovery nor wind-driven infiltration. The windiest day, 10 December (3.0 m/s), lies close to the fit (+1.2 kWh-eq.), so wind alone does not explain the 9 December residual.

### Appendix F: Gas-day alignment of meter and register data {#appendix-gas-day-alignment}

**Why 06:00 boundaries.** The distribution operator's smart gas meter (GRDF Gazpar) reports a daily index read at 06:00 ([TotalEnergies](https://www.totalenergies.fr/particuliers/gaz/compteur-gazpar/suivi-consommation-gazpar)). This matches the European gas day, defined as 05:00-05:00 UTC in winter, i.e. 06:00-06:00 local time in France ([Regulation (EU) 2017/459, Art. 3(16)](https://eur-lex.europa.eu/eli/reg/2017/459/oj)). Splitting register increments at midnight misallocates night heating, such as the DRL policy's 03:00 preheats, relative to this gas day.

**Evidence.** Over the 26 days with both registers available before the 70°C baseline (6 November - 1 December), the day-to-day standard deviation of the gas-to-register ratio drops from 0.082 with midnight boundaries to 0.030 with 06:00 boundaries. Midnight allocation is kept as a sensitivity: it gives a similar pooled DRL gas estimate (-142.9 ± 169.2 kWh, -9.6%, 22 days) with a tighter on/off fit (R² = 0.84).

### Appendix G: Heat-pump results in detail {#appendix-hp-analysis}

This appendix complements [Annual heat-pump evaluation](#annual-heat-pump-evaluation).

**Baselines.** The outdoor-reset curve already captures part of the efficiency gain. It lowers the water target in mild weather, raising heat-pump COP from 2.68 to 3.16 and cutting heating electricity by 18.5% relative to *Setback + 55°C*. Comfort degrades slightly: lower water temperatures slow the morning recovery, and the deficit grows from 763 to 855 K·h.

Removing the setback eliminates the deficit. *Constant + reset* delivers 13.0% more heat than *Setback + reset*, since the room stays warmer at night, and uses 9.9% more heating electricity; it still uses 10.5% less than *Setback + 55°C*. Without a cold-morning recovery, its backup share falls to 10.6% and its system COP rises slightly, to 2.81. Heat-pump COP falls to 3.03, however: 35% of the heat pump's running time is at night (against under 1%), when it is colder outdoors and the reset curve sets hotter water.

**DRL policy.** The DRL policy uses 36.5% less heating electricity than *Setback + 55°C*, 22.1% less than *Setback + reset* and 29.1% less than *Constant + reset*. It nearly eliminates the setback baselines' cold periods; against *Constant + reset*, it accepts a small residual deficit (32 K·h) for the saving. Backup electricity falls to 8% of heating electricity, against 25%, 20% and 11% for the baselines. Heat-pump electricity also falls, although the heat pump delivers more heat than under the setback baselines: the policy runs at lower water temperature, and full-load operation drops to 5% of December-February running time, against 41%, 38% and 21%.

**Savings decomposition.** Against the setback baselines, the saving comes from efficiency: delivered heat is almost unchanged (within 1%). I compare annual COPs, i.e. seasonal performance factors over the year:

$$
\overline{\mathrm{COP}}_{\mathrm{HP}}=\frac{\sum_t \dot Q_{\mathrm{HP},t}}{\sum_t P_{\mathrm{HP},t}},\qquad
\overline{\mathrm{COP}}_{\mathrm{sys}}=\frac{\sum_t \left(\dot Q_{\mathrm{HP},t}+\dot Q_{\mathrm{bk},t}\right)}{\sum_t \left(P_{\mathrm{HP},t}+P_{\mathrm{bk},t}\right)}
$$

Sums run over the 15-minute time steps $$t$$ of the year (delivered heat is reconstructed from simulation outputs; see [Appendix H](#appendix-heat-reconstruction)). For equal heat, electricity scales with the inverse system COP: 2.25 / 3.52 ≈ 0.64 and 2.73 / 3.52 ≈ 0.78, i.e. reductions of 36% and 22% that account for nearly all of the savings against the setback baselines. Against *Constant + reset*, both factors contribute: the heat ratio is 4818 / 5432 ≈ 0.89 and the COP ratio 2.81 / 3.52 ≈ 0.80, so electricity scales by about 0.71, a 29% reduction.

**Backup and electricity by time of day.** Most of *Setback + 55°C*'s backup use is morning recovery: 67% of it occurs between 06:00 and 09:00 (deep setback, low outdoor air temperature). Under *Setback + reset*, this share falls to 43%, and evening backup (18:00-22:00) rises from 27 to 94 kWh. Both setback baselines start the occupied period from the setback: from November to March, the room averages 18.6°C and 18.8°C at 06:00. *Constant + reset* avoids the recovery (26% of its backup in the morning) by holding 21°C all night, at the cost of 782 kWh of night electricity. The DRL policy sits in between, with a shallow setback: over the same months, the median nightly minimum is 20.3°C, the room averages 20.7°C at 06:00, and reheating runs slowly at low water temperature.

<div class="hs-table" markdown="1" role="region" aria-label="Annual heat-pump heating electricity by time of day" tabindex="0">

| Heating electricity, kWh | Setback + 55°C | Setback + reset | Constant + reset | DRL policy |
| --- | ---: | ---: | ---: | ---: |
| Night | 12 | 3 | 782 | 383 |
| Daytime | 2145 | 1755 | 1149 | 986 |

</div>

The policy's night electricity is about half that of *Constant + reset*, and its daytime electricity is the lowest of the four controllers.

### Appendix H: Reconstructing heat-pump delivered heat {#appendix-heat-reconstruction}

This appendix details how the annual COPs in [Annual heat-pump evaluation](#annual-heat-pump-evaluation) are computed.

The simulation reports electricity but not delivered heat, so heat-pump heat is rebuilt with the EnergyPlus formulation, $$\dot Q_{\mathrm{HP},t}=\dot Q_{\max,t}\,\mathrm{PLR}_t\,\mathrm{CR}_t$$, from the reported part-load ratio $$\mathrm{PLR}_t$$ and cycling ratio $$\mathrm{CR}_t$$ (on-time fraction of the step when the load is below the minimum part-load ratio, 1 otherwise), with $$\dot Q_{\max,t}$$ evaluated at the water target. For the outdoor-reset baselines, $$T_w$$ is the reset-curve value, which the setpoint manager applies at the supply node.

Feeding this heat back through $$f_{\mathrm{EIR}}$$ reproduces reported heat-pump electricity within 0.6% over the year for all four runs.

</div>
