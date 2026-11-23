---
layout: post
title:  "Scala concurrency: Future composition"
date:   2015-04-17 17:00:00
categories: scala concurrency future parallel
comments: true
published: false
---

I've been playing with Scala for a while now, and except some minor (but still annoying) problems, mostly with tooling and IDE support, so far I've been impressed.

## Sequences

Let's start with a simple monitoring agent that will periodically consume some REST endpoints exposed by Apache Spark drivers (custom monitoring and RDD querying API)
The agent it self is quite simple: discover endpoints to monitor (Spark driver may be hosted by one cluster slave or another), then schedule a call to relevant endpoints.
For the first part (discovery), I've digged deeper in Scala concurrent API and tried Futures composition. So nice I wanted to write it down here.

~~~scala

//Vanilla web client using spray-client
class SimpleWebClient(implicit system: ActorSystem) {
  import system.dispatcher

  val pipeline: HttpRequest => Future[HttpResponse] = sendReceive

  def get(url: String): Future[String] = {
    val futureResponse = pipeline(Get(url))
    futureResponse.map {
      _.entity.asString
    }
  }
}

def discoverEndPoints(instances: Seq[String], webClient: SimpleWebClient)(implicit ec: ExecutionContext): List[Option[String]] = {

  val futures = instances.map { instance =>
    portRange.map { port =>
      val testUrl = s"http://$instance:$port/monitor/health"
      webClient.get(testUrl).map { x => Some(s"http://$instance:$port") }.recover { case err => None }
    }
  }.flatMap { x => x }

  //Future.sequence will nicely transform a List[Future[String]] to a Future[List[String]]
  //Then Await.result will block until end of execution
  val longTimeout = Timeout(20 seconds)
  Await.result(Future.sequence(futures.toList), longTimeout.duration)
}
~~~

Then take all defined options, representing actual discovered end points

~~~scala
discoverEndPoints(instances,client).flatMap { x => x }
~~~

## Flat map

Sometimes asynchronous calls are not chained but nested. Something must be executed inside something already asynchronously executed, and you end up with nested Futures.

~~~scala
import scala.concurrent.Future
import scala.concurrent.ExecutionContext.Implicits.global

val nested = Future {
  println("Hey i'm doing something quite long!")
  Thread.sleep(2000)
  Future {
    println("Hey, me too!")
    Thread.sleep(2000)
  }
}

nested: scala.concurrent.Future[scala.concurrent.Future[Unit]] = scala.concurrent.impl.Promise$DefaultPromise@39120715
~~~

Future comes with a flatMap operation that helps flatten things out

~~~scala
val flatten = nested.flatMap { x => x }

flatten: scala.concurrent.Future[Unit] = scala.concurrent.impl.Promise$DefaultPromise@955038a
~~~

## For comprehension

A nicer and more readable way of flattening nested future executions can be achieved with a for comprehension.

~~~scala
def doFirst(): Future[String] = {
  Future {
    println("doing !")
    Thread.sleep(1000)
    "done"
  }
}
  
def doSecond(firstResult: String): Future[String] = {
  Future {
    println(s"doing after first $firstResult!")
    Thread.sleep(1000)
    "done"
  }
}
  
val flatten = for {
  first  <- doFirst()
  second <- doSecond(first)
} yield second

flatten: scala.concurrent.Future[String] = scala.concurrent.impl.Promise$DefaultPromise@14de639c
~~~

