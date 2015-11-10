---
layout: post
title:  "Slick queries"
date:   2015-09-28 17:00:00
categories: scala database slick orm
comments: true
---

Some more examples and explanations about Slick, that I recently used to write a new service. 
For that purpose I digged deeper in Slick querying capabilites, as I needed more than simple reads. 

## A simple CRUD example

Using following Slick table definition; mapping to a SQL schema is quite straightforward.

```scala
package foo.persistent

import slick.driver.MySQLDriver.api._
import scala.concurrent.ExecutionContext.Implicits.global
import scala.util.Sorting

case class Attribute(userId: Option[Int], name: String, currentValue: Option[String])

class Attributes(tag: Tag) extends Table[Attribute](tag, "Attribute") {
  def userId = column[Int]("User_Id")
  def name   = column[String]("Name")
  def currentValue = column[String]("CurrentValue")
  def * = (userId.?, name, currentValue.?) <> (Attribute.tupled, Attribute.unapply)
}
```

Here you get a mapping between the case class _Attribute_ and its persistent pair.

#### **Reads with filters**

```scala
package foo.persistent

import slick.driver.MySQLDriver.api._

object AttributeQueries {

  private def simpleFilter(a: Attributes, id: Int, attrName: String) = {
    a.userId === id && a.name === attrName
  }

  def getAttribute(id: Int, attrName: String)(implicit db: Database, tq: TableQuery[Attributes]) = {
    db.run(tq.filter(simpleFilter(_, id, attrName)).result.headOption)
  }
}
```

This snipet illustrates a common usage: reading one row for a given filter. Note the implicit parameters declaration, that will help to use queries in both container and unit tests code.

#### **Deleting and creating one row**

```scala
  private def equalsFilter(a: Attributes, toCheck: Attribute) = {
    a.userId === toCheck.userId && a.name === toCheck.name
  }

  def addAttribute(a: Attribute)(implicit db: Database, tq: TableQuery[Attributes]) = {
    db.run(tq.filter(equalsFilter(_, a)).delete andThen (tq += a).transactionally)
  }
```

#### **Deleting and creating multiple rows**

```scala

  private def userScopeAttrsFilter(a: Attributes, id: Int) = {
    a.userId === id
  }

  private def setAttributes(filter: Attributes => Rep[Boolean], toInsert: List[Attribute])(implicit db: Database, tq: TableQuery[Attributes]) = {
    db.run(((tq.filter(filter).delete andThen (tq ++= toInsert))).transactionally)
  }

  def setUserAttributes(id: Int, toInsert: List[Attribute])(implicit db: Database, tq: TableQuery[Attributes]) = {
    setAttributes(userScopeAttrsFilter(_, id), toInsert)
  }
```

Attributes are first filtered, then deleted, and then list passed as argument is inserted. Transactionally.

#### **Updating**

```scala
  def setUserAttributeCurrentValue(userId: Int, attrName: String, curVal: String)(implicit db: Database, tq: TableQuery[Attributes]) = {
    
    val q = for { a <- tq if a.userId === userId && a.name === attrName } 
      yield a.currentValue
      
    db.run(q.update(curVal))
  }
```

Note the use of for comprehension here, the yield part is here to retain the columns to update.
You can print the resulting SQL update statement with:

```scala
  val dbioAction = q.update(curVal)
  println(dbioAction.updateStatement)
```

#### **Unit testing**

The testing phase

```scala
package foo.persistent.test

import org.junit.Test
import scala.concurrent._
import scala.concurrent.duration._
import scala.util.Random

import slick.driver.MySQLDriver.api._
import org.junit.runner.RunWith
import org.junit.Test

class AttributeTest {
  
  private val driver = "com.mysql.jdbc.Driver"
  implicit val database = Database.forURL("jdbc:mysql://localhost:3306/MySqlDB?user=foo&password=bar", driver = driver)
  
  import foo.persistent.Attribute
  import foo.persistent.Attributes
  import foo.persistent.AttributeQueries._
  
  implicit val attrTable = TableQuery[Attributes]
  
  val await = 1 second
  
  @Test
  def testUserAttributesCRUD() {
    val userId = new Random().nextInt(1e6.toInt)
    val attr = Attribute(Some(userId), "testAttr", Some("1"))
    
    var returned = Await.result(addAttribute(attr), await)
    assert(returned == 1, "Number of rows inserted should be 1")
    
    var fetched = Await.result(getAttribute(userId, "testAttr"), await)
    assert(fetched.length == 1, "Fetched size should be 1")
  }
}
```

#### **In action**

We could create an Akka Actor that will receive request messages and respond with slick future results, as following

```scala
package foo.persistent

import akka.actor.Actor
import akka.actor.ActorLogging
import akka.actor.actorRef2Scala
import slick.driver.MySQLDriver.api.Database
import slick.lifted.TableQuery

case class AddAttribute(a: Attribute)
case class GetUserAttribute(userId: Int, attrName: String)
case class SetUserAttributes(userId: Int, attributes: List[Attribute])
case class SetUserAttributeCurrentValue(userId: Int, attrName: String, currentValue: String)

class PersistentAttribute extends Actor with ActorLogging {

  lazy implicit val db = Database.forName("java:comp/env/jdbc/foocon")
  lazy implicit val attributes = TableQuery[Attributes]
  
  import AttributeQueries._
  
  def receive = {
    case GetUserAttribute(id, attrName) => sender ! getUserAttribute(id, attrName)
    
    case SetUserAttributes(id, toInsert) => sender ! setUserAttributes(id, toInsert)
    
    case SetUserAttributeCurrentValue(id, attrName, value) => sender ! setUserAttributeCurrentValue(id, attrName, value)

    case AddAttribute(a) => sender ! addAttribute(a)
  }
}
```

## More complex queries

#### **Queries with IN set parameter**

It's an usual use case: you need something like

```sql
SELECT * FROM MyTable WHERE Field IN ('A','B')
```

Slick DSL provides operator to do that. Here is an example:

```scala
val possibleNames = List("A","B")
val query = for {
              r <- tq
              if r.name inSetBind possibleNames
            } yield r
```

#### **Queries with custom SQL functions**

Let's say you want to return the closest location for a given couple of latitude and longitude. 
A solution is to use the (Haversine formula)[https://en.wikipedia.org/wiki/Haversine_formula], that uses sinus, cosinus, arc cosinus and radians functions.

Here is a way to access those functions (here with underlying MySQL):

```scala
import slick.driver.MySQLDriver.api._

val sin     = SimpleFunction.unary[Double, Double]("sin")
val acos    = SimpleFunction.unary[Double, Double]("acos")
val cos     = SimpleFunction.unary[Double, Double]("cos")
val radians = SimpleFunction.unary[Double, Double]("radians")

def closest(lat: Double, lon: Double)(implicit db: Database, tq: TableQuery[Locations]) = {
  val query = tq.sortBy { city => 
    acos(cos(radians(lat)) * cos(radians(city.lat)) * cos(radians(city.lon) - radians(lon)) + sin(radians(lat)) * sin(radians(city.lat)))
  }
  db.run(query.take(1).result)
}
```
