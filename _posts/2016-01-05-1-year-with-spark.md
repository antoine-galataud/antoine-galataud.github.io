---
layout: post
title:  "1 year with Spark"
date:   2016-01-04 17:00:00
categories: spark ec2
comments: true
visible: 0
---

I've been using [Apache Spark](http://spark.apache.org) for 1 year, and I wanted to share some thoughts and tips about it.

## Context

We decided to go for Spark at [Airboxlab](https://foobot.io) firstly to ingest and analyze stream of sensors data. We design, build and sell air quality monitoring products, that are used to monitor and trigger actions based on air quality measurements. 

We had several options on the table (AWS Kinesis, Apache Storm, ...) but we decided to pick Spark for the following reasons:

- unified platform for data streaming and batch analysis (lambda architecture), with machine learning capabilities
- heterogeneous team with different background and technical skills
- tight budget

As of now, some other options may be available to you, like AWS Kinesis Firehose.

We started with Spark 1.2.0 in test, and went in production with 1.3.0 one month later.
 
Our first Spark job was a streaming job, one to clean and store sensor data sent by devices. It made us discover Spark architecture, application deployment process, and fault tolerance semantics.

## Spark cluster deployment

I won't go into details here as it has been extensively described in main [Spark documentation](?)

Here is just a quick reminder of main Spark processes

- *Master*: this is the main process responsible for coordinating cluster, scheduling jobs, restarting failed workers, ...
- *Worker*: a worker node is where executors can be launched.
- *Executor*: started by workers for a given application. There may be 1 or thousands of them, depending on task configuration. They execute the application and store data in memory or in persistent stores.
- *Driver*: application submitted to the cluster that contains the main() method.

![Cluster](http://spark.apache.org/docs/latest/img/cluster-overview.png)

There are 3 deployment methods if you want to run your own cluster:

- Standalone (comes with AWS EC2 deployment scripts)
- Mesos
- YARN

And there are several companies that sell Spark cluster management, like Databricks (created by creators of Apache Spark), Hortonworks, Cloudera, and even AWS and Google are proposing services.

Here comes the first question you may be asking yourself: will I invest in my own Spark clusters (probably several if you have test environments), or can I use an hosted and managed cluster?

At Airboxlab, we have our own clusters in different regions that are used to run streaming applications, but we also use Databricks when we perform one-shot batch analysis or need to schedule a job.

### Own cluster VS Managed cluster

Having your own cluster will let choose your configuration, that may not be easy with a provider. For instance, Databricks doesn't let you choose your AWS instance type (it's a r3.2xlarge and that's it!).

Another important point is that, especially in the case of clusters dedicated to batches, or even with streaming applications that run on over-sized clusters where there is CPU and RAM available, you could share instances for other tasks. Mesos and YARN let you share resources between clusters, so you can efficiently allocate resources and avoid wasting money.

But there are also advantages using an hosted solution: you don't need to know a lot about Spark or system administration before you start your first data exploration job. Not all teams have someone available to setup (and maintain) a cluster, and Spark is all about giving instant access to big data analysis. In that perspective, a managed cluster is a good solution.

It can also be interesting if you want to temporarily create a cluster: Spark version upgrade testing, scheduled jobs, external users access to your data and jobs, ...

Last but not least: you don't need a cluster to start testing Spark! You will see it when you start reading [Spark programming guide](http://spark.apache.org/docs/latest/programming-guide.html), Spark can run on your own machine, just pick a reduced dataset and don't try to load terabytes of data.
That's one of the main strengths of Spark here, you can develop and test your job entirely locally.

### Deploying Spark 

### Spark EC2

Say you decide to give a try to Spark with your own standalone cluster, on AWS. Spark comes with a set of scripts that let you deploy a cluster from a command line. Documentation is available [here](http://spark.apache.org/docs/latest/ec2-scripts.html). You can deploy inside or outside of a VPC, define your spot instance price, or choose your instance types for both master and workers.

Speaking of master and workers, there is a first budget optimization you can do here: you can share the master node, that will rather go unoccupied with only the master process and your driver. You can start one or more workers on it.

Spark EC2 will also do several other things:

- create 2 Hadoop clusters, one said ephemeral because it's started on SSD instance storage, another said persistent (not started by default). You can use it to store and fetch data on HDFS
- create a Tachyon cluster for caching in memory
- add monitoring agents with Ganglia

### Cluster management

- adding nodes
- archiving and clean up: applications and logs
- Monitoring
    - Ganglia
    - Drivers

## Spark application deployment

Good, you have your own cluster now! It's time to run something on it.

### Writing a streaming application 

- cores are expensive! share resources 
- stateful operators aren't persistent stores
- Output operations: use pooling 
- receiver fault tolerance: exactly once
- batch interval

### Life cycle

- submission
- Checkpointing
- Graceful shutdown 

### Tuning

- block interval
- checkpointing method

## Spark cluster management

