---
layout: post
title:  "Microservices first"
date:   2016-04-18 10:00:00
categories: microservices architecture
comments: true
published: false
---

You have a greenfield project, with an expected medium/large size, and/or you plan to offer very different services and grow your teams quickly while keeping a fast pace of feature delivery. Microservices *can* be a good architectural pattern (no silver bullet), and I strongly believe that *monolith first* approach should be avoided as much as possible.

Here is why:

### Almost immediate benefit of splitting code into strongly isolated components

Not all team members have enough experience or discipline to do it in a monolithic application. 

That also brings clear vision on who does what, so you can manage teams and taks assignments more easily. 

Same applies for someone who leaves the company: his work boundaries are easier to identify, thus making it simpler to decide what to do next.

### Code that fits in one head

When you change a piece of code, you can't, and don't want to, remember all the complex dependencies existing with other parts of the application.

### "My precious"

Pride is a strong feeling that we often meet in development teams, and even if correct rules are set to enforce collaboration, having clear ownership and responsibilities over modules is an advantage for those who want to sign their *chef d'oeuvre*.

### "Your code, your bug"

I've fought this maxim over the years, as I think everyone in the team should be able to debug every piece of code; that's also a good way to have a look at other developer's work. But that kind of (often insidious) culture still exists.

### Team motivation

It's easier to split responsibilities and ownership, have each developer own a set of microservices ("my precious" at a higher level), working with recent application development pattern... This can help keeping teams motivation high.

### Who wants to split the monolith? 

Nobody. 

That can be a daunting task, people responsible for large parts of the monolith may have already left, test coverage could be ridiculously small, letting you either hike in the dark or add a huge preliminary test writing phase... 

No really, there are very few changes you can really split the monolith, apart from few small already isolated pieces that splitting will bring no benefit at all.

### Can do without all the overhead (at first)

Microservices architecture adds a lot of overhead to development and operations teams: communication between services, deployment, monitoring... that can slow down the start of a project, and it's hard to convince stakeholders of the future benefits of something; they only see delay in time to market. Here are some tricks to go faster:

- One benefit of microservices is data access isolation. Each service should have its own datastore, and that's easily understandable. However, this adds complexity to your service design and creation,  and DB administration processes. For the beginning, it's OK to use 1 database with different schemas, or even a single schema with different user permissions on tables
- Use only 1 code repo, with sub-repos, keeping in mind they will be splitted
- Use only 1 automated continuous deployment pipeline, and make it configurable (ability to chose which service to deploy and where), keeping in mind it will be replicated and your teams will grow and will start to really split ownership.
- Prefer a hosted centralized logging solution instead of deploying your own: loggly, datadog... There are plenty of great services out there and this should be cheap enough at the beginning.
