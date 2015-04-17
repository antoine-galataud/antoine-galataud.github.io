---
layout: post
title:  "Scala concurrency: Future composition"
date:   2015-04-17 17:00:00
categories: scala concurrency future parallel
comments: true
---

I've been playing with Scala for a while now, and except some minor (but still annoying) problems, mostly with tooling and IDE support, so far I've been impressed.

Today I've created a simple monitoring agent that will periodically consume some REST endpoints exposed by Apache Spark drivers (in-house monitoring/RDD querying API, more on this later)
The agent it self is quite simple: discover endpoints to monitor (Spark driver may be hosted by one cluster slave or another), then schedule a call to relevant endpoints.
For the first part (discovery), I've digged deeper in Scala concurrent API and tried Futures composition. So nice I wanted to write it down here.

```scala

//Vanilla Wweb client using spray-client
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

  val futures = new ListBuffer[Future[Option[String]]]()
  instances.foreach { instance =>
    (4140 to 4150).foreach { port =>
      val testUrl = s"http://$instance:$port/monitor/health"
      val future = webClient.get(testUrl).map { x => Some(s"http://$instance:$port") }.recover { case err => None }
      futures += future
    }
  }

  //Future.sequence will nicely transform a List[Future[String]] to a Future[List[String]]
  //Then Await.result will block until end of execution
  val longTimeout = Timeout(20 seconds)
  Await.result(Future.sequence(futures.toList), longTimeout.duration)
}
```

This is very powerful and makes me think of Java invokeAll on steroids. Also have a look at Future.traverse().
Then you just need to take result and filter defined options

```
discoverEndPoints(instances,client).filter { x => x.isDefined }.map { _.get }
```