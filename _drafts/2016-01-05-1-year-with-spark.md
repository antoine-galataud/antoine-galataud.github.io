---
layout: post
title:  "1 year with Spark"
date:   2016-01-04 17:00:00
categories: spark ec2
comments: true
visible: 0
---

I've been using [Apache Spark](http://spark.apache.org) for 1 year, and I wanted to share some thoughts and tips about it.

Spark is beautiful. It has a strong and simple API, a vibrant community, a wide ecosystem and lot of satellite projects. However, it doesn't come for free: you need to understand its API, internal structures, and deployment methodologies. Setting up a cluster, maintaining, designing applications and jobs, ... All of this can be overwhelming and looks like a daunting task!

The goal of this article is to provide overview, instructions and tips on how to build, deploy and maintain a distributed data analytics application based on Spark, with a particular focus on Spark Streaming.  

## Context

We decided to go for Spark at [Airboxlab](https://foobot.io) firstly to ingest and analyze streams of sensors data. We design, build and sell air quality monitoring products, that are used to monitor and trigger actions based on air quality measurements. 

We had several options on the table (AWS Kinesis, Apache Storm, ...) but we decided to pick Spark for the following reasons:

- unified platform for data streaming and batch analysis (lambda architecture), with machine learning capabilities
- heterogeneous team with different background and technical skills
- tight budget

As of now, some other options may be available to you, like AWS Kinesis Firehose.

We started with Spark 1.2.0 in test, and went in production with 1.3.0 few months later.
 
Our first Spark job was a streaming job, one to clean and store sensor data sent by devices. It made us discover Spark architecture, application deployment process, and fault tolerance semantics.

## Spark cluster topology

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

### Own cluster VS Managed cluster

Having your own cluster will let choose your configuration, that may not be easy with a provider. For instance, Databricks doesn't let you choose your AWS instance type (it's a r3.2xlarge and that's it!).

Another important point is that, especially in the case of clusters dedicated to batches, or even with streaming applications that run on over-sized clusters where there is CPU and RAM available, you could share instances for other tasks. Mesos and YARN let you share resources between clusters, so you can efficiently allocate resources and avoid wasting money.

But there are also advantages using an hosted solution: you don't need to know a lot about Spark or system administration before you start your first data exploration job. Not all teams have someone available to setup (and maintain) a cluster, and Spark is all about giving instant access to big data analysis. In that perspective, a managed cluster is a good solution.

It can also be interesting if you want to temporarily create a cluster: Spark version upgrade testing, scheduled jobs, external users access to your data and jobs, ...

Last but not least: you don't need a cluster to start testing Spark! You will see it when you start reading [Spark programming guide](http://spark.apache.org/docs/latest/programming-guide.html), Spark can run on your own machine, just pick a reduced dataset and don't try to load terabytes of data.
That's one of the main strengths of Spark, you can develop and test your whole job locally.

### Deploying Spark on AWS EC2

Say you decide to give a try to Spark with your own standalone cluster, on AWS. Spark comes with a set of scripts that let you deploy a cluster from a command line. Documentation is available [here](http://spark.apache.org/docs/latest/ec2-scripts.html). You can deploy inside or outside of a VPC, define your spot instance price, or choose your instance types for both master and workers.

Speaking of master and workers, there is a first budget optimization you can do here: you can share the master node, that will rather go unoccupied with only the master process and your driver. You can start one or more workers on it.

Spark EC2 will also do several other things:

- create 2 **Hadoop** clusters, one said ephemeral because it's started on SSD instance storage, another said persistent (not started by default). It allows you to store and fetch data on HDFS, and it's also used by Spark internals and application checkpointing.
- create a **Tachyon** cluster for in memory caching
- add monitoring agents with **Ganglia**

When your cluster is built, there are 2 web UIs available where you can monitor Spark and your instances:

- <code>http://&lt;spark_master&gt;:8080/</code> is the Spark Web interface. There you can check health of master, workers, executors and jobs.
- <code>http://&lt;spark_master&gt;:5080/ganglia/</code> is the Ganglia master UI (monitoring of hardware, processes, memory, ...).

### Cluster management

Your cluster is up and running, you may now wonder what you will have to do to keep it healthy. There are some things you need to automate to ensure nothing breaks without you being alerted, and also to simplify provisioning (adding and retiring nodes).  

#### Adding nodes

Spark EC2 scripts doesn't help on this (hey, they already did a lot!). The way we do it at Airboxlab is based on AWS AMIs: we build an AMI from one of the worker nodes freshly created and configured. 

The first thing is to let your master node know about this new node: you have to edit spark configuration (*slaves* files under spark and spark-ec2) and hadoop configuration (*slaves* under ephemeral-hdfs) to add the host name of your newly created instance. Don't forget to *r-sync* all these files (*spark-ec2/copy-dir* command).
 
When you launch a new instance from this AMI, there are processed that must started so your node is operational:

- start Hadoop data node: <code>sudo /root/ephemeral-hdfs/bin/start-dfs.sh</code>
- start Ganglia agent: <code>sudo /usr/sbin/gmond</code>
- start Spark worker: <code>nohup sudo /root/spark/bin/spark-class org.apache.spark.deploy.worker.Worker spark://<MASTER_HOSTNAME>:7077 &</code>

Note: if you use Tachyon, above steps apply too.

#### Scheduling clean up

Jobs are started on worker nodes and will produce logs in <code>$SPARK_HOME/work/</code>. Each application jar version will also be stored on each worker running it. If you run a lot of them, disk space will decrease.
Below are cleanup tasks that can be scheduled with <code>cron</code> on each worker node and that removes logs and jars after 30 days. **Warning**: this assumes you redeploy at least every 30 days!

```bash
find /root/spark/work/ -type f -name "std*" -mtime +30 -delete
find /root/spark/work/ -type f -name "*.jar" -mtime +30 -delete
```

Also, Spark AWS deployment comes with a Hadoop cluster that also needs maintenance. Hadoop logs cleanup task can be scheduled the same way:

```bash
find /mnt/ephemeral-hdfs/logs -name "hadoop*.log.201*" -type f -mtime +10 -delete
```

#### System failures handling

You may have started with 1 or 2 worker nodes, but you may end up with dozens of them. Eventually, one or more servers will fail. They will. You have to anticipate it: a streaming job may not stop too long!
Few tips to anticipate a failure, in case you chose standalone deployment mode (different approaches apply for Mesos or YARN):

- On AWS, **create AMIs** from both master and worker node types. We already talked about the latter, but it can help to have an image for the former. This way you can start a new master instance and restart your workers one by one to point to the master 
- Spark deployment guide already covers this: have a **standby master**
- You could also study the creation of a **standby cluster**: one that is an exact replica of the running one, but that you let shut down (so you save the price of running instances, but not EBS volumes unfortunately). It can be created on a different AWS availability zone or region than the other one, in case the first may become unavailable for a moment. It can also be used for *blue/green* types of deployment.

#### Monitoring

Monitoring is essential and can't be skipped. In our case, with streaming jobs that must run 24/7 in multiple clusters of different data-centers, monitoring and alerting are vital. 
 
Your first weapons are Spark and Ganglia UIs, which are very good at collecting monitoring information about instances. Spark UI will help you find failed jobs and stages, application exceptions (log files are accessible in *Executors* tab), receiver exceptions (*Streaming* tab).  

You also need to be alerted when something goes wrong; that's something we do with logstash (1 by cluster node) by analyzing jobs and workers log files for specific exceptions.

Spark master also comes with a [REST API](http://spark.apache.org/docs/latest/monitoring.html#rest-api) that you can query periodically to check health of each job.    

In the particular case of a streaming application, you can also monitor:

- **batch processing time**: if it's frequently above your configured batch interval, your job is too slow at processing received and records and lags behind. Another hint for that is an increasing number of waiting batches. You need to either increase batch interval, add cores/mem to your job, optimize it.
- **input stream pending records**: if you use a broker like Kafka or RabbitMQ, check that your job is able to process incoming events. Spark has flow control mechanisms to move pressure back to the sender, still you may want your data to be processed in a timely manner.

## Spark application deployment

Good, you have your own cluster now! It's time to run something on it.

### Writing a streaming application 

- cores are expensive! share resources 
- stateful operators aren't persistent stores
- Output operations: use pooling 
- batch interval
- testing
    - can be fully tested locally
    - split business logic and input/output code
- Querying streaming RDDs
    - keep a trace
    - expose as rest API

### Life cycle

- submission
- checkpointing
- Graceful shutdown 

### Tuning

- block interval
- checkpointing method: not on S3

