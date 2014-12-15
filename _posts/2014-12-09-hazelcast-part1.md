---
layout: post
title:  "Distributed computing with Hazelcast: part I"
date:   2014-12-14 10:00:00
categories: imdg hazelcast distributed
comments: true
---

## Context
Performance and scaling matter, and will matter more and more as amount of data stored grows and complexity of data processing increases. There are tools and techniques that drive away the need to continuously tune your SQL requests to gain 1 or 2 sec (and then lose 1 min again when there are 1 more million rows stored in your table and your query plan changes completely).
Embrassing new techniques requires a change of mentality, as I've discovered recently, and people are often reluctant to change. Often unconsciously: just listen how they think the design of a new software by reusing patterns they saw in the past, even if the problem and the volume of data are different.

Problem comes also from requirements definition in the early stages of a project: performance is often relegated in test phase, something that you only need to check and adjust a bit at the end of your development phase before releasing your software. Although I'm not a fan of performance-driven development (it can introduce biases by making developpers chose simplistic solutions and say no to important business requirements), performance should be a concern from the beginning to the end, in every steps.

It necessarily requires chosing patterns and tools quite early, as it is really costy to change an entire module/process when realizing it doesn't run as fast as expected. Tooling is about obvious things like storage, but also monitoring and benchmarking: I'm convinced they must be companions of all developpers in a team.

Scaling horizontally is something quite common nowadays, and sounds logical to many of us. But logical becomes natural only by practicing, testing, failing a few times.
6 months ago, I've introduced horizontal scaling and distributed computing in the projects I'm working for, with multiple workshops, hands on and talks, and I still hear "why do you use distributed tasks and caches for this? We can use a SQL cursor and fetch the entire data needed with paging..."
I won't discuss the pros and cons of different techniques. It just let me realize how difficult it is to make people change their habits and embrasse new concepts.

I've learned from past failures: if you need to introduce a change that will have a big impact, that can make a project fail or succeed, then make it as simple as possible, involve people from the start and communicate (ok, that's true for everything, but even more here).

Hazelcast is, compared to other similars solutions, fits well in a project: simple API using Java standards (java.util, java.concurrent, ...),  seamless integration, perfect deployment scheme. We've tested it and selected some of its features, and it's now our principal distributed computing tool for a project that is being run on databases with several GBs of data, huge batches, complex processes with multiple iterations over data.

In this post, I'll introduce Hazelcast and the way we integrated it. In part II, how we designed big caches (data design, warm-up, updates...) and heavy distributed jobs.



