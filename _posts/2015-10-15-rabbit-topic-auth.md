---
layout: post
title:  "RabbitMQ topic authorization"
date:   2015-10-15 09:00:00
categories: messaging rabbitmq mqtt stomp authorization
comments: true
published: false
---

In the context of my current job at [Airboxlab](http://airboxlab.com), we're making use of RabbitMQ for both internal and external communications. 

One of the main external usage is connecting devices with the MQTT protocol. For that we use rabbitmq-mqtt plugin which can be simply enabled using:

~~~bash
rabbitmq-plugins enable rabbitmq-mqtt
~~~

MQTT 3.1 protocol supports authentication by giving username and password as CONNECT headers. But there is no out-of-the-box solution for proper authorization: is MQTT client authorized to subcribe or publish to a particular topic?

RabbitMQ has embedded authorization mechanisms, that can work in conjuction with external authorization plugins (http and ldap plugins for instance) but they only apply to exchanges and queues, not routing keys nor topics.

That's why I decided to write a custom RabbitMQ plugin. It is based on the channel interceptor mechanism: whenever a basic.publish, queue.bind, queue.unbind, exchange.bind or exchange.unbind is processed, channel process calls the interceptor that will ask for permissions to whatever authorization mechanism is in place on the RabbitMQ cluster.

Here is a snipet of interception plugin code:

~~~erlang
intercept(#'basic.publish'{routing_key = RoutingKeyBin} = Method, 
          Content, 
          _State = #state{user = User, vhost = VHost}) ->
    RoutingKey = rk(VHost, RoutingKeyBin),
    check_write_permitted(RoutingKey, User),
    {Method, Content};
~~~

You can find the complete code and installation instructions [here](https://github.com/airboxlab/rabbitmq-topic-authorization).

Note that RabbitMQ team is planning to add routing key/topic authorization in future versions (>=3.8.0).

