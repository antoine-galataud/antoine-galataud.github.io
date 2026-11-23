---
layout: post
title:  "Accessing data sources from Databricks Spark instances"
date:   2015-12-31 09:00:00
categories: spark databricks security vpc ec2
comments: true
published: false
---

If you use a Spark cluster to crunch data, there are chances you will get input from various data sources. They may be managed by storage providers like AWS S3, or they could lay in your own databases, like MySQL, or Elasticsearch.
If these managed data sources are deployed on AWS EC2, they will probably have access restrictions based on IP filtering (security groups). If you have your own managed Spark cluster, you have different options: put it in the same VPC, setup a rule in the data source instance security group to allow access to spark cluster security group, ...

If you use Databricks, the problem becomes trickier: instances are started in their own dedicated VPC, with specific security groups. Preferred option is then to use [VPC peering](http://docs.aws.amazon.com/AmazonVPC/latest/UserGuide/vpc-peering.html) so both VPCs can talk to each other.
To do so you can follow VPC peering guidelines in AWS documentation; just don't forget to update your route tables by adding target VPCs CIDR block in source VPCs (can be unidirectional or bidirectional). This is extensively explained in this *Updating Route Tables for Your VPC Peering Connection* section.

But that could work only if CIDR blocks of both VPCs are not overlapping. 
For instance, let's assume that the VPC containing your data source instances has the following routes[^1] defined:

|Destination|Target          |
|:---------:|:--------------:|
|10.0.0.0/8 |local           |
|0.0.0.0/0  |internet gateway|

<br>
Because Databricks instances are started in a VPC with 10.97.0.0/16 CIDR block, you can't add a rule in route tables to make 10.97.0.0/16 addressed go to this VPC.

Hopefully, there is another option: whitelist Spark cluster IPs when cluster is started. 
This requires to write a Python script that can then be run as a notebook in Databricks UI. 
A guide is available in Databricks configuration (Workspace > Databricks Guide > AWS Configuration) but it covers only the other way: making external resources access Databricks instances.

I wrote a custom one to allow Spark instances access other instances. 

#### Requirements:

- define a new empty security group and assign it to the instances you want to make available from Spark
- grab the security group name of your Spark cluster workers (something like *dbc-*)
- edit the script and add/replace the following information:
  - security group names of the 2 points above
  - AWS access key, secret key and region used to query EC2
  - ports and protocol used to define rules
  
#### What the script does, step by step:

- fetches the list of IP addresses of Spark cluster, creates a CIDR block for each
- fetches the custom security group you define for the purpose
- create security group rules for each tuple (IP Address, port, protocol) 
- revoke all rules in the custom security group and add new ones created in previous step 

You can find the full script on [Github](https://github.com/antoine-galataud/databricks-utils)

[^1]: Route tables can be found in AWS VPC -> Route Tables tab 