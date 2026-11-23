---
layout: post
title:  "DynamoDB, the bad"
date:   2016-02-17 17:00:00
categories: nosql dynamodb
comments: true
published: false
---

At the time I'm writing this post, I've been using Amazon DynamoDB for more than 1 year, and I'd like to share some thougths and experience about it.

On the good side, AWS isn't lying: DynamoDB is very, very available. In one year, my team has suffered only 1 service unavailability across 3 AWS regions. 

It's also extremely easy to configure via their UI or their SDKs, and using it in projects. For instance, the Java SDK introduces a domain specific language that is intuitive to understand. The python SDK is also very good.

However, there are a lot of bad points or missing features that make DynamoDB a goot fit only for starters, not for big projects and/or with high volumes.

### Verbose SDK

Even if the SDK looks good at the beginning and is well documented, you quickly end up with the feeling something is wrong in your code when you have more than 20 lines of code just to execute simple query on a hash key and extract the result.

AWS recently introduced a new way to build queries with an expression language that has also his own quircks, for instance the important number of common words that are reserved and for which you need a special treatment.

### No way to organize tables

There is no way to group tables in environments. For instance, if you have multiple projects, and for each a development, a staging and a production, you can't organize your tables to reflect these structures. You end up with all your tables in the same view, and you have to use IAM to define what access rules and permissions for each of them.

### Smaller ecosystem

Other NoSQL systems, like Apache Cassandra or Ryak, have much more support from the community. That's the drawback of having a proprietary system, the vendor or you have to build all the tools around.
For instance, there is no driver for Apache Spark.

### No automatic throughput scaling

You have to define read and write throughput for each table. AWS allows crossing the limit for short burst sessions, after that requests get throttled, and if too many piles up they get rejected. That's ok if you have predictable throughput, not at all if you have frequent load spikes during the day. 
Scripts exist to check consumption and update throughput accordingly, and there are also methods in the SDK to modify it before operations known to be resource-consuming, but it often becomes tricky to get predictable results.

### Limits in throughput config

You can decrease throughput for a particular table only 4 times a day, and there is no visible way to ask AWS support for a limit increase, although some users report they have been allowed much more.

### No backup service

One of the main pain in the ass: no backup service, they only propose something around Data Pipeline and Elastic Map Reduce. You can use DynamoDB Stream for instant asynchronous replication of your operations, but that's yet another table with same throughput to allocate. 

Various scripts exist, but they are ok only for small tables (less than 100GB). Above that, they are inefficient and take too long to execute.

I wish there was something like in RDS, where scheduled backup is a service.

### No local network access for VPCs

If you host applications in a virtual private cloud, there is no way to access DynamoDB without going through the internet (gateway or NAT instance). That causes concerns about availability (if you have NAT instances, and they go down, then so are your services), and of course performance.

### Poor cloudwatch monitoring

There are some cloudwatch metrics available for free, but with a minimum of 1 minute range for statistics, it's not easy to see what's going on!


