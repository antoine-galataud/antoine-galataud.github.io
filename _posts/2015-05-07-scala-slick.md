---
layout: post
title:  "Accessing database in Scala with Slick"
date:   2015-05-07 17:00:00
categories: scala database slick orm
comments: true
published: false
---

Continuing to discover Scala and its ecosystem, I've started to use Slick (v3), an elegant database query and ORM tool.
I've started to use it while developping a service in Scala that had to access a MySql database.

I post here a very simple example: I need to fetch data from a table and post-process it to match an expected output format.
Here, I have a table of cities, its schema is: (id, city_name, latitude, longitude, location_name).
My requirement is to provide this list grouped by city, a city may have several locations.

~~~scala
package foo

import slick.driver.MySQLDriver.api._
import scala.concurrent.ExecutionContext.Implicits.global

object Queries {

  def allCities(lastSync: String) = sql"""
    select id, city_name, lat, lon, location 
    from Cities 
  """
    .as[(Int, String, Double, Double, String)]
    .map {
      _.groupBy { _._2 }
        .mapValues { _.map { v => (v._1, v._3, v._4, v._5) } }
    }
}
~~~

This allCities uses Slick plain sql feature. It's only a definition of the query, that we can execute in an Akka actor in response to a user request:

~~~scala
package foo

class PersistentCities extends Actor with ActorLogging {

  val db = Database.forName("java:comp/env/jdbc/mypool")

  def receive = {
    case "cities" => sender ! db.run(allCities)
  }
}
~~~

Here I use a jdbc connection pool accessed via JDNI, but there are ways to get a Connection/DataSource.

The good thing here is that my query is defined somewhere (typed DBIOAction, a monad) but will get executed only with db.run().
Also, db.run() does not return a result but a Future, giving me the possibility to manage queries execution asynchronously.

Another nice feature I used is composition of queries. For instance, let's say you want to execute something after a first statement, you can do it like this:

~~~scala
db.run(query1 andThen query2)
~~~




